import { NextResponse } from 'next/server';
import { authorizeDealStaff } from '@/lib/dealAuth';
import { houseIsOnDeal } from '@/lib/dealUpdates';
import { getSupabaseServiceRoleClient } from '@/lib/supabaseServer';
import { emailEveryoneOnPhaseChange } from '@/lib/dealEmail';
import { notifyDealParticipants } from '@/lib/notify';
import { escapeHtml } from '@/lib/email';
import { celebrationFor, dealType, phaseLabelFor } from '@/lib/dealKind';
import {
  closingDateLabelFor,
  leaseStartLabelFor,
  phaseChangeError,
  phaseChangeUpdates,
} from '@/lib/phaseRules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * PHASE UPDATE - Bearer/cookie JSON API for the native mobile app.
 *
 * Mirrors updatePhaseAction's per-phase validation in
 *   admin/app/dashboard/clients/[id]/actions.ts
 *
 * POST /api/deals/[id]/phase  body {
 *   phase, offer_amount?, offer_house_id?, counter_offer_amount?,
 *   closing_date?, closing_amount?, closed_message?,
 *   lease_rate?, lease_rate_basis?, lease_start?      (lease deals)
 * }
 *   → { ok:true }  on success
 *   → { ok:false, error } with a clear message otherwise
 *
 * Authorize: lib/dealAuth - the web deal actions' rule (deal staff incl.
 * law-firm attorneys, who can see the deal, on a live plan).
 *
 * Per-target-phase validation lives in lib/phaseRules (shared with the web
 * action). Sales: offer amount + house, counter amount, closing date +
 * amount, final amount. Leases: proposed rent + property, counter rent,
 * lease signing date + agreed rent, agreed rent. Under contract always goes
 * through the dedicated flow.
 */

const VALID_PHASES = [
  'searching',
  'awaiting_offer',
  'offer_made',
  'counter_offer',
  'under_contract',
  'closing',
  'closed',
] as const;
type Phase = (typeof VALID_PHASES)[number];

// Milestone copy: celebrationFor in lib/dealKind (kind- and flavor-aware).

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const a = await authorizeDealStaff(
      req,
      params.id,
      'id, firm_id, client_id, phase, kind, transaction_type, property_class, closing_amount, lease_rate, lease_rate_basis'
    );
    if (!a.ok) return NextResponse.json({ ok: false, error: a.error }, { status: a.status });
    const me = a.me;
    const deal = a.deal;

    const json = (await req.json().catch(() => ({}))) as {
      phase?: string;
      offer_amount?: number | null;
      offer_house_id?: string | null;
      counter_offer_amount?: number | null;
      closing_date?: string | null;
      closing_amount?: number | null;
      closed_message?: string | null;
      lease_rate?: number | null;
      lease_rate_basis?: string | null;
      lease_start?: string | null;
    };

    const phase = json.phase as Phase | undefined;
    if (!phase || !VALID_PHASES.includes(phase)) {
      return NextResponse.json(
        { ok: false, error: 'A valid phase is required.' },
        { status: 400 }
      );
    }

    const service = getSupabaseServiceRoleClient();
    const d = deal as {
      id: string;
      firm_id: string;
      client_id: string | null;
      phase: string | null;
      closing_amount: number | null;
    };

    const previousPhase = d.phase;

    // -- PER-PHASE REQUIRED INFO (only when the phase actually changes) -------
    const blocked = phaseChangeError(deal as any, phase, json);
    if (blocked) return NextResponse.json({ ok: false, error: blocked });
    if (json.offer_house_id && !(await houseIsOnDeal(d.id, json.offer_house_id)))
      return NextResponse.json({ ok: false, error: 'That property is not on this deal.' }, { status: 400 });

    // Build the update payload - include the provided phase-specific fields.
    const updates = phaseChangeUpdates(deal as any, phase, json);

    const { error } = await service
      .from('client_searches')
      .update(updates)
      .eq('id', d.id);
    if (error) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 500 }
      );
    }

    // Activity row.
    try {
      await service.from('activities').insert({
        firm_id: d.firm_id,
        search_id: d.id,
        actor_id: me.user_id,
        action: 'phase_change',
        target: phase,
        metadata: {
          offer_amount: json.offer_amount ?? null,
          counter_offer_amount: json.counter_offer_amount ?? null,
          closing_amount: json.closing_amount ?? null,
          closing_date: json.closing_date ?? null,
          closed_message: json.closed_message ?? null,
          offer_house_id: json.offer_house_id ?? null,
          lease_rate: json.lease_rate ?? null,
          lease_start: json.lease_start ?? null,
        },
      });
    } catch (e: any) {
      console.error('[/api/deals/[id]/phase] activity failed', e?.message || e);
    }

    // Auto-add the closing (or lease signing) date, and a lease's start, as
    // important_dates rows when we get them.
    const keyDates: Array<{ label: string; date: string }> = [];
    if (json.closing_date) keyDates.push({ label: closingDateLabelFor(deal as any), date: json.closing_date });
    if (json.lease_start && dealType(deal as any).lease)
      keyDates.push({ label: leaseStartLabelFor(deal as any), date: json.lease_start });
    for (const kd of keyDates) {
      try {
        await service.from('important_dates').upsert(
          {
            firm_id: d.firm_id,
            search_id: d.id,
            label: kd.label,
            date: kd.date,
            created_by: me.user_id,
          },
          { onConflict: 'search_id,label' as any, ignoreDuplicates: false }
        );
      } catch (e: any) {
        console.error(
          '[/api/deals/[id]/phase] important_dates upsert failed',
          e?.message || e
        );
      }
    }

    // Auto-celebrate transitions to milestone phases (mirrors updatePhaseAction).
    const celebration = celebrationFor(phase, deal as any);
    if (phase !== previousPhase && celebration) {
      try {
        await service.from('messages').insert({
          firm_id: d.firm_id,
          search_id: d.id,
          sender_id: me.user_id,
          body: celebration,
        });
      } catch (e: any) {
        console.error(
          '[/api/deals/[id]/phase] celebration message failed',
          e?.message || e
        );
      }
      // Push (best effort).
      try {
        const base =
          process.env.SITE_URL || 'https://realtorportal.parallelstudios.co';
        await fetch(base + '/api/notifications/send-push', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ searchId: d.id, kind: 'phase_change' }),
        });
      } catch {}
      // Email every party on the deal.
      try {
        await emailEveryoneOnPhaseChange({
          searchId: d.id,
          newPhase: phase,
          actorUserId: me.user_id,
        });
      } catch {}
      // SMS milestone announcement.
      try {
        const siteUrl =
          process.env.SITE_URL || 'https://realtorportal.parallelstudios.co';
        const dealUrl = siteUrl + '/deal/' + d.id;
        const phaseLabel = phaseLabelFor(phase, deal as any);
        await notifyDealParticipants({
          searchId: d.id,
          subject: `Deal milestone: ${phaseLabel}`,
          text: celebration + '\n\nOpen the deal: ' + dealUrl,
          html: `<p>${escapeHtml(
            celebration
          )}</p><p><a href="${dealUrl}">Open the deal &rarr;</a></p>`,
          sms_text: celebration + ' - ' + dealUrl,
          excludeUserId: me.user_id,
          // The phase email above already covers email; this is the text.
          channels: { email: false },
        });
      } catch (e: any) {
        console.error('[/api/deals/[id]/phase] notify failed', e?.message || e);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('[/api/deals/[id]/phase]', err);
    return NextResponse.json(
      { ok: false, error: err?.message || 'Unexpected error' },
      { status: 500 }
    );
  }
}
