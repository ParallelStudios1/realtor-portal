import { getSupabaseServiceRoleClient } from './supabaseServer';
import { emailEveryoneDealEvent } from './dealEmail';

/**
 * Email the right people about newly shared documents.
 *
 *   everyone   → every party on the deal (minus whoever uploaded)
 *   restricted → only the named recipients, resolved server-side from
 *                document_recipients (never from a list the browser sends)
 *   firm       → nobody outside the team, so no email
 */
export async function notifyDocumentsShared(input: {
  searchId: string;
  documentIds: string[];
  names: string[];
  folder?: string | null;
  visibility: 'everyone' | 'restricted' | 'firm' | string;
  actorUserId: string | null;
}): Promise<{ sent: number }> {
  if (input.visibility === 'firm' || input.names.length === 0) return { sent: 0 };

  let onlyEmails: string[] | null = null;
  if (input.visibility === 'restricted') {
    const service = getSupabaseServiceRoleClient();
    const { data: recips } = await service
      .from('document_recipients')
      .select('user_id, recipient_email')
      .in('document_id', input.documentIds.length ? input.documentIds : ['00000000-0000-0000-0000-000000000000']);
    const emails = new Set<string>();
    const userIds: string[] = [];
    for (const r of (recips as any[]) || []) {
      if (r.recipient_email) emails.add(String(r.recipient_email).toLowerCase());
      if (r.user_id) userIds.push(r.user_id);
    }
    if (userIds.length) {
      const { data: users } = await service.from('users').select('email').in('id', userIds);
      for (const u of (users as any[]) || []) if (u.email) emails.add(String(u.email).toLowerCase());
    }
    onlyEmails = [...emails];
    if (onlyEmails.length === 0) return { sent: 0 };
  }

  const what =
    input.names.length === 1 ? input.names[0] : `${input.names.length} documents`;
  const folder = (input.folder || '').trim();
  const plural = input.names.length > 1;
  return emailEveryoneDealEvent({
    searchId: input.searchId,
    subjectPrefix: plural ? 'New documents' : 'New document',
    headline: plural
      ? 'New documents on your deal'
      : folder && folder !== 'General'
        ? `New ${folder.toLowerCase()} document`
        : 'New document on your deal',
    body: `shared ${what} on the deal.`,
    hash: '#documents',
    actorUserId: input.actorUserId,
    onlyEmails,
  });
}
