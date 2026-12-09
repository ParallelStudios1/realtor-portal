'use client';

/**
 * Open (or download) a deal document in a new tab.
 *
 * The tab is opened synchronously inside the click so popup blockers and
 * mobile Safari allow it, then pointed at a short-lived signed URL once the
 * server has checked the person may see this file.
 */
export async function openDocument(opts: {
  documentId?: string;
  storagePath?: string;
  download?: boolean;
}): Promise<void> {
  const win = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
  try {
    const res = await fetch('/api/documents/sign-url', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        document_id: opts.documentId,
        storage_path: opts.storagePath,
        download: !!opts.download,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.url) {
      throw new Error(json?.error || `Couldn't open the document (${res.status}).`);
    }
    if (win && !win.closed) win.location.href = json.url as string;
    else window.location.href = json.url as string;
  } catch (e) {
    if (win && !win.closed) win.close();
    throw e;
  }
}
