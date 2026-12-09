'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabaseBrowserClient } from '@/lib/supabaseBrowser';
import { useToast } from '@/components/Toast';

export type UploadParty = {
  key: string;
  label: string;
  userId: string | null;
  email: string | null;
};

/**
 * "Add documents" for anyone who can see documents on a deal — the attorney,
 * the realtor, a lender. Files go straight to storage with a one-time signed
 * URL from /api/documents/upload-url, then /api/documents/record saves them,
 * records who may see them and emails the right people.
 */
export function DealUpload({
  searchId,
  parties,
  allowTeamOnly = false,
}: {
  searchId: string;
  parties: UploadParty[];
  /** Host staff can keep a file to their own team. */
  allowTeamOnly?: boolean;
}) {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [visibility, setVisibility] = useState<'everyone' | 'restricted' | 'firm'>('everyone');
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);

  async function upload() {
    if (files.length === 0) return toast.show('Choose a file first.', { variant: 'error' });
    if (visibility === 'restricted' && !parties.some((p) => chosen[p.key])) {
      return toast.show('Pick at least one person to share with.', { variant: 'error' });
    }
    setPending(true);
    try {
      const saved: Array<{ path: string; name: string; mime: string | null; size: number }> = [];
      for (const file of files) {
        const r = await fetch('/api/documents/upload-url', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ searchId, fileName: file.name }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j?.token) throw new Error(j?.error || 'Could not start the upload.');
        const { error } = await supabase.storage
          .from('client-docs')
          .uploadToSignedUrl(j.path, j.token, file, { contentType: file.type || undefined });
        if (error) throw error;
        saved.push({ path: j.path, name: file.name, mime: file.type || null, size: file.size });
      }
      const rec = await fetch('/api/documents/record', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          searchId,
          files: saved,
          visibility,
          recipients:
            visibility === 'restricted'
              ? parties.filter((p) => chosen[p.key]).map((p) => ({ userId: p.userId, email: p.email }))
              : [],
        }),
      });
      const rj = await rec.json().catch(() => ({}));
      if (!rec.ok || !rj?.ok) throw new Error(rj?.error || 'Could not save the document.');
      toast.show(
        (saved.length === 1 ? 'Document shared' : `${saved.length} documents shared`) +
          (rj.notified ? ` · ${rj.notified} notified` : '') +
          '.',
        { variant: 'success' }
      );
      setFiles([]);
      setChosen({});
      setOpen(false);
      router.refresh();
    } catch (e: any) {
      toast.show(e?.message || 'Upload failed.', { variant: 'error' });
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-secondary px-3 py-1.5 text-xs">
        <svg aria-hidden viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Add
      </button>
    );
  }

  const options: Array<{ v: 'everyone' | 'restricted' | 'firm'; t: string }> = [
    { v: 'everyone', t: 'Everyone on the deal' },
    ...(allowTeamOnly ? [{ v: 'firm' as const, t: 'My team only' }] : []),
    { v: 'restricted', t: 'Specific people' },
  ];

  return (
    <div className="mb-4 w-full space-y-4 rounded-xl border border-ink-200 bg-ink-50/60 p-4">
      <div>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => setFiles(Array.from(e.target.files || []))}
          accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.heic,.txt"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-ink-300 bg-white px-4 py-5 text-sm font-medium text-ink-700 transition hover:border-ink-400"
        >
          {files.length === 0
            ? 'Choose files'
            : files.length === 1
              ? files[0].name
              : `${files.length} files selected`}
        </button>
      </div>

      <div>
        <div className="label mb-1.5">Who can see it</div>
        <div className="flex flex-wrap gap-1.5">
          {options.map((o) => (
            <button
              key={o.v}
              type="button"
              onClick={() => setVisibility(o.v)}
              className={
                'rounded-full border px-3 py-1.5 text-xs font-medium transition ' +
                (visibility === o.v
                  ? 'border-ink-900 bg-ink-900 text-white'
                  : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300')
              }
            >
              {o.t}
            </button>
          ))}
        </div>
        {visibility === 'restricted' && (
          <div className="mt-2.5 rounded-xl border border-ink-200 bg-white p-3">
            {parties.length === 0 ? (
              <p className="text-xs text-ink-500">No one else is on this deal yet.</p>
            ) : (
              <ul className="space-y-2">
                {parties.map((p) => (
                  <li key={p.key}>
                    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-700">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-ink-300"
                        checked={!!chosen[p.key]}
                        onChange={(e) => setChosen((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                      />
                      {p.label}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={pending || files.length === 0}
          onClick={upload}
          data-loading={pending ? 'true' : undefined}
          className="btn-primary px-4 py-2 text-sm"
        >
          {pending ? 'Uploading…' : 'Share'}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setOpen(false);
            setFiles([]);
          }}
          className="btn-ghost text-sm"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
