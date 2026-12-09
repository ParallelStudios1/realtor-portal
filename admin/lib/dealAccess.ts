import { getSupabaseServiceRoleClient } from './supabaseServer';
import { isDealStaff } from './staff';

/**
 * One answer to "what may this person do on this deal?" — shared by the
 * universal deal page, the document signed-URL route and the document upload
 * routes, so the three can never disagree again.
 *
 * Everything here runs with the service role and makes its own decision, the
 * same way the pages that use it already did. Callers pass the signed-in user
 * (from getMe() or resolveCaller()).
 */

export type DealViewer = {
  user_id: string;
  email: string | null;
  role: string | null;
  firm_id: string | null;
  firm_type?: string | null;
};

export type DealAccess = {
  deal: { id: string; firm_id: string; client_id: string | null; realtor_id: string | null; attorney_email: string | null };
  /** Staff of the firm that owns the deal (realtors, admins, law-firm attorneys). */
  isHostStaff: boolean;
  isPrincipalClient: boolean;
  participant: {
    id: string;
    role: string;
    house_id: string | null;
    can_view_documents: boolean;
    can_view_financials: boolean;
    can_view_messages: boolean;
    can_view_dates: boolean;
  } | null;
  /** Attorney on the deal (participant row or the deal's attorney_email). */
  isAttorney: boolean;
  hasAccess: boolean;
  canSeeDocuments: boolean;
  canSeeFinancials: boolean;
  canSeeMessages: boolean;
  canSeeDates: boolean;
};

const COLLAB_ROLES = new Set(['realtor', 'co_realtor']);

export async function getDealAccess(
  dealId: string,
  viewer: DealViewer
): Promise<DealAccess | null> {
  const service = getSupabaseServiceRoleClient();
  const { data: deal } = await service
    .from('client_searches')
    .select('id, firm_id, client_id, realtor_id, attorney_email')
    .eq('id', dealId)
    .maybeSingle();
  if (!deal) return null;

  const myEmail = (viewer.email || '').toLowerCase();
  const isHostStaff =
    !!viewer.firm_id && viewer.firm_id === (deal as any).firm_id && isDealStaff(viewer);
  const isPrincipalClient = !!(deal as any).client_id && (deal as any).client_id === viewer.user_id;

  const { data: rows } = await service
    .from('deal_participants')
    .select(
      'id, role, house_id, user_id, external_email, can_view_documents, can_view_financials, can_view_messages, can_view_dates'
    )
    .eq('search_id', dealId);
  const mine =
    ((rows as any[]) || []).find((p) => p.user_id === viewer.user_id) ||
    ((rows as any[]) || []).find(
      (p) => !!myEmail && (p.external_email || '').toLowerCase() === myEmail
    ) ||
    null;

  const isAttorney =
    mine?.role === 'attorney' ||
    (!!(deal as any).attorney_email &&
      String((deal as any).attorney_email).toLowerCase() === myEmail);

  const full = isHostStaff || isPrincipalClient;
  // A realtor or co-realtor on the deal is a full collaborator on documents,
  // whatever an old row's flag says (mirrors the database's collab rights).
  const collab = !!mine && COLLAB_ROLES.has(mine.role);

  return {
    deal: deal as any,
    isHostStaff,
    isPrincipalClient,
    participant: mine
      ? {
          id: mine.id,
          role: mine.role,
          house_id: mine.house_id ?? null,
          can_view_documents: !!mine.can_view_documents,
          can_view_financials: !!mine.can_view_financials,
          can_view_messages: !!mine.can_view_messages,
          can_view_dates: !!mine.can_view_dates,
        }
      : null,
    isAttorney,
    hasAccess: full || !!mine || isAttorney,
    canSeeDocuments: full || collab || isAttorney || !!mine?.can_view_documents,
    canSeeFinancials: full || collab || isAttorney || !!mine?.can_view_financials,
    canSeeMessages: full || collab || isAttorney || !!mine?.can_view_messages,
    canSeeDates: full || collab || isAttorney || !!mine?.can_view_dates,
  };
}

type DocLike = {
  id: string;
  visibility?: string | null;
  uploaded_by?: string | null;
};

/**
 * Filter a deal's documents down to what this viewer may see.
 *   - host staff see everything
 *   - everyone else: 'everyone' documents, 'restricted' documents they're a
 *     named recipient of, and anything they uploaded themselves
 *   - 'firm' (team-only) documents never leave the host firm
 */
export async function filterVisibleDocuments<T extends DocLike>(
  docs: T[],
  viewer: Pick<DealViewer, 'user_id' | 'email'>,
  isHostStaff: boolean
): Promise<T[]> {
  if (isHostStaff) return docs;
  const restrictedIds = docs
    .filter((d) => (d.visibility || 'everyone') === 'restricted')
    .map((d) => d.id);
  let allowed = new Set<string>();
  if (restrictedIds.length > 0) {
    const service = getSupabaseServiceRoleClient();
    const { data: recips } = await service
      .from('document_recipients')
      .select('document_id, user_id, recipient_email')
      .in('document_id', restrictedIds);
    const myEmail = (viewer.email || '').toLowerCase();
    allowed = new Set(
      ((recips as any[]) || [])
        .filter(
          (r) =>
            r.user_id === viewer.user_id ||
            (!!myEmail && (r.recipient_email || '').toLowerCase() === myEmail)
        )
        .map((r) => r.document_id)
    );
  }
  return docs.filter((d) => {
    if (d.uploaded_by && d.uploaded_by === viewer.user_id) return true;
    const v = d.visibility || 'everyone';
    if (v === 'everyone') return true;
    if (v === 'restricted') return allowed.has(d.id);
    return false;
  });
}
