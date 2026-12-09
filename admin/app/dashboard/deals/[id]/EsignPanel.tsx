'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Section, Pill } from '@/components/ui';

/**
 * Signing links panel for a deal.
 *
 * Product decision: we do NOT integrate the DocuSign API. The realtor creates
 * the envelope in DocuSign (or any e-sign tool) and pastes the signing link
 * here, optionally tying it to a specific uploaded document. Every party on the
 * deal can then open the link (esign_envelopes participant-read policy).
 *
 * - canManage (firm staff): see the paste form + the list.
 * - everyone else (client, attorney, co-realtor): read-only list of links.
 */

export type EsignDocument = {
  id: string;
  name: string;
  storage_path: string;
};

/** A person on the deal who can be designated as a required signer. */
export type SignerCandidate = {
  key: string;
  name: string;
  role: string | null;
};

type Signer = {
  key: string;
  name: string;
  role?: string | null;
  signed?: boolean;
  signed_at?: string | null;
};

/** Normalize the legacy/new recipients shapes into { label, signers }. */
function readRecipients(recipients: any): { label: string | null; signers: Signer[] } {
  if (Array.isArray(recipients)) {
    return {
      label: recipients.find((r: any) => r?.label)?.label ?? null,
      signers: recipients.filter((r: any) => r?.key || r?.name),
    };
  }
  return {
    label: recipients?.label ?? null,
    signers: Array.isArray(recipients?.signers) ? recipients.signers : [],
  };
}

export type EsignEnvelopeRow = {
  id: string;
  envelope_id: string;
  envelope_url: string | null;
  status: string;
  recipients: any;
  completed_at: string | null;
  created_at: string;
  document_id: string | null;
};

export type EsignPanelProps = {
  searchId: string;
  documents: EsignDocument[];
  envelopes: EsignEnvelopeRow[];
  canManage?: boolean;
  /** People on the deal the realtor can mark as required signers. */
  signerCandidates?: SignerCandidate[];
};

const STATUS_TONE: Record<string, 'neutral' | 'amber' | 'green' | 'red'> = {
  created: 'neutral',
  sent: 'amber',
  delivered: 'amber',
  completed: 'green',
  declined: 'red',
  voided: 'neutral',
};

const STATUS_LABEL: Record<string, string> = {
  sent: 'Awaiting signature',
  delivered: 'Awaiting signature',
  completed: 'Signed',
  declined: 'Declined',
  voided: 'Voided',
  created: 'Draft',
};

function StatusBadge({ status }: { status: string }) {
  return <Pill tone={STATUS_TONE[status] || 'neutral'}>{STATUS_LABEL[status] || status}</Pill>;
}

export function EsignPanel({
  searchId,
  documents,
  envelopes,
  canManage = true,
  signerCandidates = [],
}: EsignPanelProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [docId, setDocId] = useState('');
  const [signerKeys, setSignerKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const docNameById = (id: string | null) =>
    id ? documents.find((d) => d.id === id)?.name || null : null;

  const toggleSignerKey = (key: string) =>
    setSignerKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );

  const toggleSigned = async (
    envelopeId: string,
    signer: Signer,
    signed: boolean
  ) => {
    setError(null);
    setTogglingKey(envelopeId + ':' + signer.key);
    try {
      const res = await fetch('/api/docusign/manual-link/signer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ envelopeId, signerKey: signer.key, signed }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `Could not update (${res.status})`);
      }
      startTransition(() => router.refresh());
    } catch (err: any) {
      setError(err?.message || 'Could not update signer.');
    } finally {
      setTogglingKey(null);
    }
  };

  const save = async () => {
    setError(null);
    setNotice(null);
    const u = url.trim();
    if (!/^https?:\/\//i.test(u)) {
      setError('Paste a full https:// signing link.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/docusign/manual-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          searchId,
          envelopeUrl: u,
          documentId: docId || undefined,
          label: label.trim() || undefined,
          signers: signerCandidates
            .filter((c) => signerKeys.includes(c.key))
            .map((c) => ({ key: c.key, name: c.name, role: c.role })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `Could not save link (${res.status})`);
      }
      setNotice('Signing link attached. Everyone on the deal can open it.');
      setFormOpen(false);
      setUrl('');
      setLabel('');
      setDocId('');
      setSignerKeys([]);
      startTransition(() => router.refresh());
    } catch (err: any) {
      setError(err?.message || 'Could not save the link.');
    } finally {
      setBusy(false);
    }
  };

  const markSigned = async (envelopeId: string) => {
    setError(null);
    setNotice(null);
    setMarkingId(envelopeId);
    try {
      const res = await fetch('/api/docusign/manual-link/status', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ envelopeId, status: 'completed' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `Could not update (${res.status})`);
      }
      startTransition(() => router.refresh());
    } catch (err: any) {
      setError(err?.message || 'Could not update status.');
    } finally {
      setMarkingId(null);
    }
  };

  return (
    <Section
      id="signatures"
      title="Signatures"
      count={envelopes.length}
      action={
        canManage ? (
          <button type="button" onClick={() => setFormOpen((v) => !v)} className="btn-secondary px-3 py-1.5 text-xs">
            {formOpen ? 'Cancel' : '+ Add signing link'}
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {canManage && formOpen && (
          <div className="space-y-3 rounded-xl border border-ink-200 bg-ink-50/50 p-4">
            <p className="text-sm text-ink-600">
              Create the envelope in DocuSign (or any e-sign tool), then paste the signing link. Everyone on the deal can open it.
            </p>
            <label className="block">
              <span className="label">Signing link</span>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://app.docusign.com/signing/…"
                disabled={busy}
                className="input mt-1"
                autoFocus
              />
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="block flex-1">
                <span className="label">Document (optional)</span>
                <select value={docId} onChange={(e) => setDocId(e.target.value)} disabled={busy} className="input mt-1">
                  <option value="">Not tied to a document</option>
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block flex-1">
                <span className="label">Label (optional)</span>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Purchase agreement"
                  disabled={busy}
                  className="input mt-1"
                />
              </label>
            </div>

            {signerCandidates.length > 0 && (
              <div>
                <span className="label">Who needs to sign?</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {signerCandidates.map((c) => {
                    const on = signerKeys.includes(c.key);
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => toggleSignerKey(c.key)}
                        disabled={busy}
                        aria-pressed={on}
                        className={
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ' +
                          (on ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-400')
                        }
                      >
                        {c.name}
                        {c.role && <span className={on ? 'text-white/70' : 'text-ink-400'}>· {c.role}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button type="button" onClick={save} disabled={busy || !url.trim()} className="btn-primary px-4 py-2 text-sm">
                {busy ? 'Saving…' : 'Attach signing link'}
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {notice}
          </p>
        )}

        {envelopes.length === 0 ? (
          !formOpen && (
            <p className="text-sm text-ink-500">
              {canManage
                ? 'Paste a DocuSign (or any e-sign) link so everyone can sign from here and you can track who has.'
                : 'No documents have been sent for signature yet.'}
            </p>
          )
        ) : (
          <ul className="-my-3 divide-y divide-ink-100">
            {envelopes.map((env) => {
              const { label: recLabel, signers } = readRecipients(
                env.recipients
              );
              const labelText =
                recLabel || docNameById(env.document_id) || 'Signing link';
              const doc = docNameById(env.document_id);
              const signedCount = signers.filter((s) => s.signed).length;
              return (
                <li key={env.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={env.status} />
                        <span className="truncate text-sm font-medium text-ink-900">
                          {labelText}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-ink-500">
                        Added {new Date(env.created_at).toLocaleDateString()}
                        {doc && <> · Document: {doc}</>}
                        {signers.length > 0 && (
                          <>
                            {' '}
                            · {signedCount}/{signers.length} signed
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {canManage &&
                        signers.length === 0 &&
                        env.status !== 'completed' &&
                        env.status !== 'voided' && (
                          <button
                            type="button"
                            onClick={() => markSigned(env.envelope_id)}
                            disabled={markingId === env.envelope_id || pending}
                            className="btn-secondary px-3 py-1.5 text-xs"
                          >
                            {markingId === env.envelope_id
                              ? 'Saving…'
                              : 'Mark signed'}
                          </button>
                        )}
                      {env.envelope_url && (
                        <a
                          href={env.envelope_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-primary px-3 py-1.5 text-xs"
                        >
                          Open to sign
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Designated signers - who must sign + check them off. */}
                  {signers.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {signers.map((s) => {
                        const busyKey = togglingKey === env.envelope_id + ':' + s.key;
                        const chip = (
                          <>
                            <span
                              aria-hidden
                              className={
                                'flex h-3.5 w-3.5 items-center justify-center rounded-full ' +
                                (s.signed
                                  ? 'bg-emerald-500 text-white'
                                  : 'border border-ink-300')
                              }
                            >
                              {s.signed && (
                                <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="3">
                                  <path d="M3 8.5l3.5 3.5L13 5" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              )}
                            </span>
                            <span className="font-medium">{s.name}</span>
                            {s.role && (
                              <span className="text-ink-400">· {s.role}</span>
                            )}
                          </>
                        );
                        const cls =
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ' +
                          (s.signed
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-ink-200 bg-white text-ink-700');
                        return canManage ? (
                          <button
                            key={s.key}
                            type="button"
                            onClick={() => toggleSigned(env.envelope_id, s, !s.signed)}
                            disabled={busyKey || pending}
                            title={s.signed ? 'Mark as not signed' : 'Mark as signed'}
                            className={cls + ' transition hover:border-ink-400 disabled:opacity-50'}
                          >
                            {chip}
                          </button>
                        ) : (
                          <span key={s.key} className={cls}>
                            {chip}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Section>
  );
}
