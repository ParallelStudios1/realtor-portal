'use client';

import { useState } from 'react';
import { openDocument } from '@/lib/openDocument';
import { LocalDateTime } from '@/components/LocalDateTime';

/**
 * Read-only list of deal documents with Open and Download. Used everywhere a
 * party (not the owning team) looks at documents: the shared deal page, the
 * client portal, the attorney view. The server decides what each person may
 * open; this only renders what it was given.
 */

export type ListedDocument = {
  id: string;
  name: string;
  mime_type: string | null;
  created_at: string;
  storage_path?: string | null;
  folder?: string | null;
  visibility?: string | null;
};

export function fileKind(mime: string | null | undefined, name?: string): string {
  const ext = (name || '').split('.').pop()?.toLowerCase() || '';
  if (mime === 'application/pdf' || ext === 'pdf') return 'PDF';
  if ((mime || '').startsWith('image/') || ['png', 'jpg', 'jpeg', 'heic', 'gif', 'webp'].includes(ext))
    return 'Image';
  if ((mime || '').includes('word') || ['doc', 'docx'].includes(ext)) return 'Word';
  if ((mime || '').includes('sheet') || (mime || '').includes('excel') || ['xls', 'xlsx', 'csv'].includes(ext))
    return 'Spreadsheet';
  return ext ? ext.toUpperCase() : 'File';
}

export function DocumentList({
  documents,
  emptyText = 'No documents shared yet.',
}: {
  documents: ListedDocument[];
  emptyText?: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (doc: ListedDocument, download: boolean) => {
    setBusy(doc.id + (download ? ':d' : ':o'));
    setError(null);
    try {
      await openDocument({ documentId: doc.id, download });
    } catch (e: any) {
      setError(e?.message || 'Could not open the document.');
    } finally {
      setBusy(null);
    }
  };

  if (documents.length === 0) {
    return <p className="py-6 text-center text-sm text-ink-500">{emptyText}</p>;
  }

  return (
    <div>
      {error && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </div>
      )}
      <ul className="-mx-1 divide-y divide-ink-100">
        {documents.map((doc) => (
          <li key={doc.id} className="flex items-center gap-3 px-1 py-3">
            <button
              type="button"
              onClick={() => go(doc, false)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink-100 text-[10px] font-semibold text-ink-600">
                {fileKind(doc.mime_type, doc.name) === 'PDF' ? 'PDF' : (
                  <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 3v4a1 1 0 0 0 1 1h4" />
                    <path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2Z" />
                  </svg>
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ink-900 hover:underline">
                  {doc.name}
                </span>
                <span className="mt-0.5 block text-xs text-ink-500">
                  {doc.folder && doc.folder !== 'General' ? doc.folder + ' · ' : ''}
                  <LocalDateTime
                    value={doc.created_at}
                    dateOptions={{ month: 'short', day: 'numeric', year: 'numeric' }}
                    placeholder=""
                  />
                  {doc.visibility === 'restricted' ? ' · Shared with you' : ''}
                </span>
              </span>
            </button>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => go(doc, false)}
                disabled={busy !== null}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                {busy === doc.id + ':o' ? 'Opening…' : 'Open'}
              </button>
              <button
                type="button"
                onClick={() => go(doc, true)}
                disabled={busy !== null}
                aria-label={'Download ' + doc.name}
                title="Download"
                className="btn-ghost px-2 py-1.5"
              >
                <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
                </svg>
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
