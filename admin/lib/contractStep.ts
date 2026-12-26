import { getSupabaseServiceRoleClient } from './supabaseServer';
import { escapeHtml } from './email';
import { notify } from './notify';
import { emailEveryoneOnPhaseChange } from './dealEmail';
import { contractStepFor, dealType } from './dealKind';
import { closingDateLabelFor, leaseStartLabelFor } from './phaseRules';

/**
 * The contract step — "Go under contract" on a sale, "Mark approved" or
 * "Mark LOI signed" on a lease — shared by the web action and the mobile
 * API so both do exactly the same thing: flip the phase, store the deposit
 * and contract link, save the key dates, capture the other side as
 * house-scoped parties, post the milestone, and email everyone.
 */

export type ContractStepPayload = {
  binding_date?: string | null;
  earnest_money_due?: string | null;
  earnest_money_amount?: number | null;
  due_diligence_end?: string | null;
  closing_date?: string | null;
  contract_url?: string | null;
  message?: string;
  // Leases: commencement / move-in. The deposit amount above is the
  // security deposit on a lease.
  lease_start?: string | null;
  // PHASE 1 - convergence capture. When the buyer-side realtor knows which
  // house they're going under contract on, they pick it here and (optionally)
  // tell us who's on the SELLING side. We mark that house under contract,
  // store the seller_* info on it, and add the listing agent / seller as
  // house-scoped deal participants (represents='seller', house_id=<house>).
  offer_house_id?: string | null;
  seller_name?: string | null;
  seller_email?: string | null;
  seller_realtor_name?: string | null;
  seller_realtor_email?: string | null;
  seller_realtor_firm?: string | null;
};

export type ContractStepDeal = {
  id: string;
  firm_id: string;
  kind?: string | null;
  transaction_type?: string | null;
  property_class?: string | null;
};

/**
 * Add a SELLER-SIDE, HOUSE-SCOPED participant to a deal and send them the
 * branded /invite/<token> email - mirroring addParticipantAction's invite
 * pattern. Used by the convergence capture in goUnderContractAction.
 *
 * Idempotent: if a participant for the same email already exists on the
 * search we skip the insert (and skip re-inviting). If a user already exists
 * with that email we auto-link via user_id so login just works.
 *
 * `house_id` scopes the party to ONE house - they will only ever see that
 * property on the deal read paths, never the buyer's other candidates.
 */
export async function addHouseScopedSellerParty(
  service: ReturnType<typeof getSupabaseServiceRoleClient>,
  opts: {
    searchId: string;
    firmId: string;
    createdBy: string;
    houseId: string;
    /** The deal, so a lease reads "landlord" instead of "seller". */
    flavor?: any;
    role: 'co_realtor' | 'seller';
    name: string | null;
    email: string | null;
    firmName: string | null;
  }
): Promise<void> {
  const lease = dealType(opts.flavor).lease;
  const step = contractStepFor(opts.flavor);
  const email = opts.email?.trim() || null;
  const name = opts.name?.trim() || null;

  // Idempotency: don't duplicate a participant for the same email+search.
  if (email) {
    const { data: existing } = await service
      .from('deal_participants')
      .select('id')
      .eq('search_id', opts.searchId)
      .ilike('external_email', email)
      .limit(1);
    if (existing && existing.length > 0) return;
  }

  // Auto-link: if a user already exists with this email, attach user_id so
  // their login resolves to the deal automatically.
  let userId: string | null = null;
  let userPhone: string | null = null;
  if (email) {
    const { data: u } = await service
      .from('users')
      .select('id, phone')
      .ilike('email', email)
      .maybeSingle();
    userId = (u as any)?.id ?? null;
    userPhone = (u as any)?.phone ?? null;
  }

  const { data: inserted, error } = await service
    .from('deal_participants')
    .insert({
      search_id: opts.searchId,
      firm_id: opts.firmId,
      house_id: opts.houseId,
      user_id: userId,
      external_email: email,
      external_name: name,
      role: opts.role,
      represents: 'seller',
      // House-scoped seller parties get the same conservative default
      // visibility as any added party - they can see docs + dates but not
      // financials or the buyer-side message thread by default.
      can_view_documents: true,
      can_view_financials: false,
      can_view_messages: false,
      can_view_dates: true,
      created_by: opts.createdBy,
    })
    .select('id')
    .single();
  if (error) {
    console.error(
      '[addHouseScopedSellerParty] insert failed',
      error.message
    );
    return;
  }

  // Branded /invite/<token> - mirrors addParticipantAction. Only when we have
  // an email to send to.
  if (!email) return;
  let invitePath: string | null = null;
  try {
    const { data: inviteRow } = await service
      .from('deal_invites')
      .insert({
        search_id: opts.searchId,
        firm_id: opts.firmId,
        participant_id: (inserted as any).id,
        role: opts.role,
        name,
        email: email.toLowerCase(),
        created_by: opts.createdBy,
      })
      .select('token')
      .single();
    if (inviteRow) invitePath = '/invite/' + (inviteRow as any).token;
  } catch (e: any) {
    console.error(
      '[addHouseScopedSellerParty] deal_invites insert threw',
      e?.message || e
    );
  }

  try {
    const { data: ctx } = await service
      .from('client_searches')
      .select(
        `firm:firms ( name ), realtor:users!client_searches_realtor_id_fkey ( full_name, email )`
      )
      .eq('id', opts.searchId)
      .maybeSingle();
    const firmName = (ctx as any)?.firm?.name || 'a Realtor Portal firm';
    const realtorName =
      (ctx as any)?.realtor?.full_name ||
      (ctx as any)?.realtor?.email ||
      (lease ? "The tenant's agent" : 'The buyer\'s agent');
    const siteUrl =
      process.env.SITE_URL || 'https://realtorportal.parallelstudios.co';
    const dealUrl = siteUrl + '/deal/' + opts.searchId;
    const primaryUrl = invitePath ? siteUrl + invitePath : dealUrl;
    const rolePretty = (opts.role === 'co_realtor' ? step.agentLabel : step.partyLabel).toLowerCase();
    const moving = lease ? 'on a lease moving forward at your property' : 'on a deal going under contract for your property';
    const otherSide = lease ? "the tenant's side" : "the buyer's side";
    const displayName = name || email;
    const safeName = escapeHtml(displayName);
    const safeRealtor = escapeHtml(realtorName);
    const safeFirm = escapeHtml(firmName);
    const subject = lease
      ? `${realtorName} (${firmName}) is moving forward on a lease at your property`
      : `${realtorName} (${firmName}) is going under contract on your listing`;
    const html = `
        <div style="font-family:system-ui,Segoe UI,Roboto,Helvetica,Arial;font-size:15px;color:#0F172A;max-width:560px;padding:24px">
          <h2 style="font-size:20px;margin:0 0 12px">You've been added to a transaction</h2>
          <p>${safeRealtor} at <strong>${safeFirm}</strong> added you as the <strong>${escapeHtml(rolePretty)}</strong> ${moving}.</p>
          <p>You'll collaborate on <em>this one property only</em> - you won't see anything else on ${otherSide}.</p>
          <p style="margin:24px 0">
            <a href="${primaryUrl}" style="display:inline-block;background:#0F172A;color:#fff;padding:10px 18px;border-radius:8px;font-weight:600;text-decoration:none">Open the transaction &rarr;</a>
          </p>
          <p style="color:#94A3B8;font-size:12px">If the button doesn't work, paste this link into your browser: ${primaryUrl}</p>
          <p style="color:#64748B;font-size:13px">Hi ${safeName}.</p>
        </div>
      `;
    const text =
      `${realtorName} at ${firmName} added you as ${rolePretty} ${moving}.\n\n` +
      `You'll collaborate on this one property only.\n\n` +
      `Open the transaction:\n${primaryUrl}`;
    await notify({
      email,
      phone: userPhone,
      subject,
      text,
      html,
      sms_text: `${realtorName} (${firmName}) added you as ${rolePretty} on a transaction. Open: ${primaryUrl}`,
    });
  } catch (e: any) {
    console.error(
      '[addHouseScopedSellerParty] notify failed',
      e?.message || e
    );
  }
}

/**
 * TWO-WAY CROSS-FIRM LINKING (Phase 2).
 *
 * When a buyer deal captures the listing agent for the house it's going under
 * contract on, the listing agent may *also* be running this same property as a
 * SELLER deal inside Realtor Portal. If so, we want to connect the two sides so
 * the seller's "Buyer interest" panel can show "1 buyer under contract" without
 * either side ever seeing the other's private data.
 *
 * We connect them by stamping `houses.listing_search_id` on the buyer-deal house
 * with the id of the matching seller deal. Matching is conservative:
 *   1. Resolve the listing agent's firm. If their email belongs to an in-app
 *      user, use that user's firm_id. (We never guess across firms by name.)
 *   2. Within that firm, find a seller-side deal (kind in 'seller','both') that
 *      owns a house whose address matches the chosen house address
 *      (case-insensitive, trimmed).
 *   3. If exactly such a deal exists, set houses.listing_search_id and log it.
 *
 * Fully best-effort and idempotent: any failure is swallowed so it can never
 * break the under-contract flip. If the column/relationship isn't present yet,
 * the try/catch around the caller absorbs it.
 */
export async function tryLinkSellerDeal(
  service: ReturnType<typeof getSupabaseServiceRoleClient>,
  opts: {
    buyerSearchId: string;
    firmId: string;
    actorId: string;
    houseId: string;
    houseAddress: string | null;
    listingAgentEmail: string | null;
  }
): Promise<void> {
  const address = opts.houseAddress?.trim();
  const listingEmail = opts.listingAgentEmail?.trim().toLowerCase();
  if (!address || !listingEmail) return;

  // Idempotency: if this house is already linked, do nothing.
  const { data: houseRow } = await service
    .from('houses')
    .select('id, listing_search_id')
    .eq('id', opts.houseId)
    .maybeSingle();
  if (!houseRow) return;
  if ((houseRow as any).listing_search_id) return;

  // 1) Resolve the listing agent's firm via an in-app user with that email.
  //    We deliberately only auto-link when the listing agent is a real user -
  //    that's the signal that "both sides run this in-app".
  const { data: agentUser } = await service
    .from('users')
    .select('id, firm_id')
    .ilike('email', listingEmail)
    .maybeSingle();
  const agentFirmId = (agentUser as any)?.firm_id as string | undefined;
  if (!agentFirmId) return;

  // 2) Find seller-side deals in that firm and match by listing-house address.
  const { data: sellerDeals } = await service
    .from('client_searches')
    // Name the relationship: houses link to deals twice (search_id and
    // listing_search_id), so a bare `houses (...)` embed errors out.
    .select('id, kind, houses!houses_search_id_fkey ( id, address )')
    .eq('firm_id', agentFirmId)
    .in('kind', ['seller', 'both']);
  if (!sellerDeals || sellerDeals.length === 0) return;

  const wantAddr = address.toLowerCase();
  let matchedSellerSearchId: string | null = null;
  for (const d of sellerDeals as any[]) {
    const dealHouses = Array.isArray(d.houses) ? d.houses : [];
    const hit = dealHouses.some(
      (h: any) => (h.address || '').trim().toLowerCase() === wantAddr
    );
    if (hit) {
      matchedSellerSearchId = d.id;
      break;
    }
  }
  if (!matchedSellerSearchId) return;
  // Don't link a deal to itself (shouldn't happen across firms, but be safe).
  if (matchedSellerSearchId === opts.buyerSearchId) return;

  // 3) Stamp the link onto the buyer-deal house.
  const { error: linkErr } = await service
    .from('houses')
    .update({ listing_search_id: matchedSellerSearchId })
    .eq('id', opts.houseId)
    .eq('search_id', opts.buyerSearchId);
  if (linkErr) {
    console.error('[tryLinkSellerDeal] link update failed', linkErr.message);
    return;
  }

  // Log it on the buyer deal so the timeline reflects the convergence.
  try {
    await service.from('activities').insert({
      firm_id: opts.firmId,
      search_id: opts.buyerSearchId,
      actor_id: opts.actorId,
      action: 'seller_deal_linked',
      target: address,
      metadata: { listing_search_id: matchedSellerSearchId, house_id: opts.houseId },
    });
  } catch (e: any) {
    console.error('[tryLinkSellerDeal] activity insert failed', e?.message || e);
  }
}

/**
 * Run the contract step on an already-authorized deal. The phase flip is the
 * source-of-truth write: if it fails nothing else happens.
 */
export async function runContractStep(
  deal: ContractStepDeal,
  actorId: string,
  payload: ContractStepPayload
): Promise<{ ok: true } | { ok: false; error: string }> {
  const service = getSupabaseServiceRoleClient();
  const flavor = deal as any;
  const isLease = dealType(flavor).lease;
  const step = contractStepFor(flavor);
  const depositAmount =
    payload.earnest_money_amount === null || payload.earnest_money_amount === undefined
      ? null
      : Number(payload.earnest_money_amount);
  if (depositAmount !== null && (!Number.isFinite(depositAmount) || depositAmount < 0))
    return { ok: false, error: 'The deposit amount must be a positive number.' };

  // Phase update is the source-of-truth write - bail out on failure so we
  // don't create a half-state (dates inserted, message posted, parties
  // emailed) without the phase actually flipping.
  const searchUpdate: Record<string, any> = { phase: 'under_contract' };
  // Only when given: a blank field must not wipe a contract link that was
  // already saved under Numbers.
  if (payload.contract_url) searchUpdate.contract_url = payload.contract_url;
  // A sale's deposit is earnest money; a lease's is the security deposit.
  if (isLease) {
    if (depositAmount !== null) searchUpdate.security_deposit = depositAmount;
    if (payload.lease_start) searchUpdate.lease_start = payload.lease_start;
  } else if (depositAmount !== null) {
    // Only when given: a blank field must not wipe earnest money that was
    // already entered under Numbers.
    searchUpdate.earnest_money = depositAmount;
  }
  // Record the chosen house on the search so the workspace / read paths know
  // which candidate converted into the live transaction.
  if (payload.offer_house_id) searchUpdate.offer_house_id = payload.offer_house_id;
  const { error: phaseErr } = await service
    .from('client_searches')
    .update(searchUpdate)
    .eq('id', deal.id);
  if (phaseErr) return { ok: false, error: phaseErr.message };

  // ---- Convergence capture: "Who's selling this house?" -------------------
  // Only runs when the realtor picked a specific house. Marks it under
  // contract, writes the seller_* fields, and links the other side as
  // house-scoped participants. All best-effort: failures here must NOT undo
  // the under-contract flip above.
  if (payload.offer_house_id) {
    try {
      const houseUpdate: Record<string, any> = { is_under_contract: true };
      if (payload.seller_name !== undefined)
        houseUpdate.seller_name = payload.seller_name?.trim() || null;
      if (payload.seller_email !== undefined)
        houseUpdate.seller_email = payload.seller_email?.trim() || null;
      if (payload.seller_realtor_name !== undefined)
        houseUpdate.seller_realtor_name =
          payload.seller_realtor_name?.trim() || null;
      if (payload.seller_realtor_email !== undefined)
        houseUpdate.seller_realtor_email =
          payload.seller_realtor_email?.trim() || null;
      if (payload.seller_realtor_firm !== undefined)
        houseUpdate.seller_realtor_firm =
          payload.seller_realtor_firm?.trim() || null;
      // Scope the write to this deal's firm + search so we never touch a
      // house on another deal even if the id is wrong.
      await service
        .from('houses')
        .update(houseUpdate)
        .eq('id', payload.offer_house_id)
        .eq('search_id', deal.id);

      // Add the listing agent (and optionally the seller) as house-scoped
      // seller-side participants. They land on the deal seeing ONLY this house.
      if (payload.seller_realtor_email || payload.seller_realtor_name) {
        await addHouseScopedSellerParty(service, {
          searchId: deal.id,
          firmId: deal.firm_id,
          createdBy: actorId,
          houseId: payload.offer_house_id,
          flavor,
          role: 'co_realtor',
          name: payload.seller_realtor_name || null,
          email: payload.seller_realtor_email || null,
          firmName: payload.seller_realtor_firm || null,
        });
      }
      if (payload.seller_email || payload.seller_name) {
        await addHouseScopedSellerParty(service, {
          searchId: deal.id,
          firmId: deal.firm_id,
          createdBy: actorId,
          houseId: payload.offer_house_id,
          flavor,
          role: 'seller',
          name: payload.seller_name || null,
          email: payload.seller_email || null,
          firmName: null,
        });
      }

      // Two-way cross-firm linking: if the listing agent also runs this same
      // property as a seller deal in-app, stamp houses.listing_search_id so the
      // two sides converge. Best-effort, idempotent - never breaks the flip.
      try {
        const { data: chosenHouse } = await service
          .from('houses')
          .select('address')
          .eq('id', payload.offer_house_id)
          .maybeSingle();
        await tryLinkSellerDeal(service, {
          buyerSearchId: deal.id,
          firmId: deal.firm_id,
          actorId: actorId,
          houseId: payload.offer_house_id,
          houseAddress: (chosenHouse as any)?.address ?? null,
          listingAgentEmail: payload.seller_realtor_email || null,
        });
      } catch (e: any) {
        console.error(
          '[goUnderContractAction] tryLinkSellerDeal failed',
          e?.message || e
        );
      }
    } catch (e: any) {
      console.error(
        '[goUnderContractAction] convergence capture failed',
        e?.message || e
      );
    }
  }

  // Insert important dates (replace any existing rows with same label).
  // Labels follow the kind of deal ("LOI signed", "Move-in", …); the closing
  // and lease-start labels match what later phase changes write, so a date
  // set here is updated in place rather than duplicated.
  const dates: Array<{ label: string; date: string }> = [];
  if (payload.binding_date)
    dates.push({ label: step.binding, date: payload.binding_date });
  if (payload.earnest_money_due)
    dates.push({ label: step.depositDue, date: payload.earnest_money_due });
  if (payload.due_diligence_end && step.diligence)
    dates.push({ label: step.diligence, date: payload.due_diligence_end });
  if (payload.lease_start && isLease)
    dates.push({ label: leaseStartLabelFor(flavor), date: payload.lease_start });
  if (payload.closing_date)
    dates.push({ label: closingDateLabelFor(flavor), date: payload.closing_date });
  for (const d of dates) {
    await service.from('important_dates').upsert(
      {
        firm_id: deal.firm_id,
        search_id: deal.id,
        label: d.label,
        date: d.date,
        created_by: actorId,
      },
      { onConflict: 'search_id,label' as any, ignoreDuplicates: false }
    );
  }

  await service.from('activities').insert({
    firm_id: deal.firm_id,
    search_id: deal.id,
    actor_id: actorId,
    action: 'phase_change',
    target: 'under_contract',
    metadata: { dates },
  });

  // Celebration message in-thread.
  await service.from('messages').insert({
    firm_id: deal.firm_id,
    search_id: deal.id,
    sender_id: actorId,
    body: step.chatLine,
  });

  // Email everyone the whole snapshot.
  try {
    await emailEveryoneOnPhaseChange({
      searchId: deal.id,
      newPhase: 'under_contract',
      message: payload.message,
      contractUrl: payload.contract_url || null,
      importantDates: dates,
      actorUserId: actorId,
    });
  } catch {}
  return { ok: true };
}
