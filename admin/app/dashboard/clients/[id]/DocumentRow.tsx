'use client';

import { useState, useTransition } from 'react';
import {
  deleteDocumentAction,
  moveDocumentFolderAction,
} from './actions';
import { useToast } from '@/components/Toast';
import { DocusignSendButton } from '@/components/DocusignSendButton';
import { openDocument } from '@/lib/openDocument';

const FOLDERS = [
  'Contracts',
  'Disclosures',
  'Inspection',
  'Appraisal',
  'Lender',
  'Title',
  'Closing',
  'General',
];

export function DocumentRow({
  clientId,
  doc,
  folders = FOLDERS,
}: {
  clientId: string;
  /** Folders for this kind of deal (lib/dealKind documentFoldersFor). */
  folders?: string[];
  doc: {
    id: string;
    name: string;
    storage_path: string;
    folder: string;
    created_at: string;
    visibility?: string | null;
  };
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [docUrl, setDocUrl] = useState<string | null>(null);

  // Signed URLs come from the server, which checks access (so this also works
  // for an invited realtor working in another firm's deal).
  async function loadSignedUrl() {
    if (docUrl) return docUrl;
    const res = await fetch('/api/documents/sign-url', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ document_id: doc.id }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.url) {
      toast.show(json?.error || 'Could not open the file.', { variant: 'error' });
      return null;
    }
    setDocUrl(json.url);
    return json.url as string;
  }

  const fail = (e: any) => toast.show(e?.message || 'Could not open the file.', { variant: 'error' });
  const audience =
    doc.visibility === 'firm' ? 'Your team only' : doc.visibility === 'restricted' ? 'Specific people' : null;

  return (
    <li className="py-1">
      <div className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-ink-50">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          onClick={() => openDocument({ documentId: doc.id }).catch(fail)}
          title="Open"
        >
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
              <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" strokeLinejoin="round" />
              <path d="M14 3v5h5" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-ink-900">{doc.name}</span>
            <span className="block text-xs text-ink-500">
              {[doc.folder || 'General', new Date(doc.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), audience]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => openDocument({ documentId: doc.id, download: true }).catch(fail)}
          className="hidden rounded-lg px-2 py-1 text-xs font-medium text-ink-500 hover:bg-ink-100 hover:text-ink-900 sm:inline-flex"
        >
          Download
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg px-2 py-1 text-ink-500 hover:bg-ink-100 hover:text-ink-900"
          aria-label="Document options"
          aria-expanded={open}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        </button>
      </div>

      {open && (
        <div className="mx-2 mb-2 mt-1 space-y-3 rounded-xl border border-ink-200 bg-ink-50/60 p-3">
          <label className="block">
            <span className="label">Folder</span>
            <select
              className="input mt-1 py-1.5"
              value={doc.folder || 'General'}
              disabled={pending}
              onChange={(e) =>
                start(async () => {
                  const r = await moveDocumentFolderAction(clientId, {
                    documentId: doc.id,
                    folder: e.target.value,
                  });
                  if (!r.ok) toast.show(r.error || 'Failed', { variant: 'error' });
                  else toast.show('Moved.', { variant: 'success' });
                })
              }
            >
              {(folders.includes(doc.folder || 'General') ? folders : [doc.folder || 'General', ...folders]).map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openDocument({ documentId: doc.id, download: true }).catch(fail)}
              className="btn-secondary px-3 py-1.5 text-xs sm:hidden"
            >
              Download
            </button>
            <DocSendInline docUrl={docUrl} loadSignedUrl={loadSignedUrl} name={doc.name} />
          </div>

          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!confirm('Delete "' + doc.name + '" permanently?')) return;
              start(async () => {
                const r = await deleteDocumentAction(clientId, doc.id);
                if (!r.ok) toast.show(r.error || 'Failed', { variant: 'error' });
                else toast.show('Deleted.', { variant: 'success' });
              });
            }}
            className="text-xs font-medium text-rose-600 hover:underline"
          >
            Delete document
          </button>
        </div>
      )}
    </li>
  );
}

function DocSendInline({
  docUrl,
  loadSignedUrl,
  name,
}: {
  docUrl: string | null;
  loadSignedUrl: () => Promise<string | null>;
  name: string;
}) {
  const [url, setUrl] = useState<string | null>(docUrl);
  return (
    <div>
      {url ? (
        <DocusignSendButton documentUrl={url} documentName={name} />
      ) : (
        <button
          type="button"
          onClick={async () => {
            const u = await loadSignedUrl();
            if (u) setUrl(u);
          }}
          className="btn-secondary px-3 py-1.5 text-xs"
        >
          Send via DocuSign
        </button>
      )}
    </div>
  );
}
