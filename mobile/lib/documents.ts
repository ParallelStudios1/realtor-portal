import * as WebBrowser from 'expo-web-browser';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from './supabase';
import { apiFetch } from './api';

/**
 * Deal documents on the phone go through the same server routes as the web:
 * the server checks who may see or add a file, so a realtor working another
 * firm's deal, an attorney or a lender all get exactly the web's access.
 */

export type DocVisibility = 'everyone' | 'firm' | 'restricted';

export const DOC_FOLDERS = [
  'General',
  'Contracts',
  'Disclosures',
  'Inspection',
  'Appraisal',
  'Lender',
  'Title',
  'Closing',
] as const;

/** Open a deal document in the in-app browser (short-lived signed link). */
export async function openDealDocument(
  doc: { id?: string | null; storage_path?: string | null },
  opts: { download?: boolean } = {}
): Promise<void> {
  const res = await apiFetch<{ url?: string }>('/api/documents/sign-url', {
    method: 'POST',
    body: {
      document_id: doc.id || undefined,
      storage_path: doc.storage_path || undefined,
      download: !!opts.download,
    },
  });
  if (!res?.url) throw new Error("Couldn't open the document.");
  await WebBrowser.openBrowserAsync(res.url);
}

/**
 * Upload a picked file to a deal: ask the server for a one-time upload slot,
 * send the bytes straight to storage, then let the server save the record,
 * log it on the timeline and email the people who can see it.
 */
export async function uploadDealDocument(params: {
  searchId: string;
  file: { uri: string; name: string; mimeType?: string | null; size?: number | null };
  visibility: DocVisibility;
  recipients?: { userId?: string | null; email?: string | null }[];
  folder?: string;
  onStep?: (label: string) => void;
}): Promise<{ ids: string[]; notified: number }> {
  const { searchId, file } = params;
  params.onStep?.('Preparing…');
  const slot = await apiFetch<{ path: string; token: string }>('/api/documents/upload-url', {
    method: 'POST',
    body: { searchId, fileName: file.name },
  });

  params.onStep?.('Reading file…');
  // Reading as base64 and converting to bytes works the same on iOS and Android.
  const base64 = await FileSystem.readAsStringAsync(file.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

  params.onStep?.('Uploading…');
  const { error } = await supabase.storage
    .from('client-docs')
    .uploadToSignedUrl(slot.path, slot.token, bytes, {
      contentType: file.mimeType || 'application/octet-stream',
    });
  if (error) throw error;

  params.onStep?.('Saving…');
  const saved = await apiFetch<{ ok: boolean; ids: string[]; notified: number }>(
    '/api/documents/record',
    {
      method: 'POST',
      body: {
        searchId,
        files: [
          {
            path: slot.path,
            name: file.name,
            mime: file.mimeType || null,
            size: file.size ?? null,
          },
        ],
        visibility: params.visibility,
        recipients: params.recipients || [],
        folder: params.folder,
        notify: true,
      },
    }
  );
  return { ids: saved?.ids || [], notified: saved?.notified || 0 };
}
