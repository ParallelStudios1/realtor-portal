'use client';

/**
 * Per-date deadline control. Renders inline under an important date:
 *   - Status pill (overdue / due soon / done / acknowledged).
 *   - Mark done + Acknowledge buttons.
 *   - Owner selector (firm teammates).
 *   - Expandable "Reminders" popover to add/remove reminder rules
 *     (offset days, channels, audience, escalate).
 *
 * Flat ink palette, no gradients/emoji. Async buttons show an inline
 * "Working…" state via useTransition.
 */
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/Toast';
import {
  addDateReminderAction,
  removeDateReminderAction,
  completeImportantDateAction,
  acknowledgeImportantDateAction,
  setDateOwnerAction,
} from '@/app/dashboard/deals/[id]/deadlineActions';

type Channel = 'email' | 'sms' | 'in_app';
type Audience = 'staff' | 'client' | 'all_parties' | 'specific';

export type DeadlineDate = {
  id: string;
  label: string;
  date: string;
  completed_at?: string | null;
  acknowledged_at?: string | null;
  escalated_at?: string | null;
  owner_user_id?: string | null;
  reminders?: Array<{
    id: string;
    offset_days: number;
    channels: string[];
    audience: string;
    escalate: boolean;
  }>;
};

type Teammate = { id: string; full_name: string | null; email: string };

const CHANNELS: { value: Channel; label: string }[] = [
  { value: 'email', label: 'Email' },
  { value: 'sms', label: 'SMS' },
  { value: 'in_app', label: 'In-app' },
];
const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'staff', label: 'Staff' },
  { value: 'client', label: 'Client' },
  { value: 'all_parties', label: 'All parties' },
  { value: 'specific', label: 'Specific person' },
];

function daysUntil(date: string): number {
  const day = String(date).slice(0, 10);
  const target = new Date(day + 'T00:00:00.000Z').getTime();
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z').getTime();
  return Math.round((target - today) / 86_400_000);
}

export function DeadlineReminderEditor({
  date,
  teammates,
  me,
  hideDone = false,
  trailing,
}: {
  date: DeadlineDate;
  teammates: Teammate[];
  /** Hide "Mark done" when the row already has its own done toggle. */
  hideDone?: boolean;
  /** Extra controls rendered at the end of the action row. */
  trailing?: React.ReactNode;
  // The current user. `teammates` EXCLUDES self (the page filters out me.user_id),
  // so without this a solo realtor would have nobody to assign as owner. We
  // render self at the top of the owner list and merge in teammates.
  me?: { id: string; fullName: string | null } | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  // Details (acknowledge, reminders, owner, calendar, remove) stay one tap
  // away so a list of dates reads cleanly.
  const [expanded, setExpanded] = useState(false);

  // Owner options: the current user first ("… (me)"), then teammates. Dedupe
  // by id so we never render self twice if they somehow appear in teammates.
  const ownerOptions: Array<{ id: string; label: string }> = [];
  if (me?.id) {
    ownerOptions.push({
      id: me.id,
      label: (me.fullName || 'Me') + ' (me)',
    });
  }
  for (const t of teammates) {
    if (me?.id && t.id === me.id) continue;
    ownerOptions.push({ id: t.id, label: t.full_name || t.email });
  }

  const reminders = date.reminders || [];
  const completed = Boolean(date.completed_at);
  const acked = Boolean(date.acknowledged_at);
  const dUntil = daysUntil(date.date);
  const overdue = !completed && !acked && dUntil < 0;
  const dueSoon = !completed && !acked && dUntil >= 0 && dUntil <= 2;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        toast.show(r.error || 'Failed', { variant: 'error' });
        return;
      }
      toast.show(okMsg, { variant: 'success' });
      router.refresh();
    });

  const link = 'text-xs text-ink-500 transition hover:text-ink-900 disabled:opacity-50';
  const ownerLabel = ownerOptions.find((o) => o.id === date.owner_user_id)?.label || null;
  return (
    <div className="mt-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <StatusPill completed={completed} acked={acked} overdue={overdue} dueSoon={dueSoon} dUntil={dUntil} />
        {!expanded && ownerLabel && <span className="truncate text-xs text-ink-500">{ownerLabel.replace(' (me)', '')}</span>}
        {!expanded && reminders.length > 0 && (
          <span className="text-xs text-ink-500">
            {reminders.length} reminder{reminders.length === 1 ? '' : 's'}
          </span>
        )}
        <button type="button" onClick={() => setExpanded((v) => !v)} className={link} aria-expanded={expanded}>
          {expanded ? 'Less' : 'More'}
        </button>
      </div>

      {expanded && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {!completed && !hideDone && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => completeImportantDateAction({ dateId: date.id }), 'Marked done.')}
              className={link}
            >
              {pending ? 'Working…' : 'Mark done'}
            </button>
          )}
          {!completed && !acked && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => acknowledgeImportantDateAction({ dateId: date.id }), 'Acknowledged.')}
              className={link}
              title="Stops escalation without marking it done"
            >
              Acknowledge
            </button>
          )}
          <button type="button" onClick={() => setOpen((v) => !v)} className={link} aria-expanded={open}>
            Reminders{reminders.length > 0 ? ` (${reminders.length})` : ''}
          </button>
          <label className="inline-flex items-center gap-1 text-xs text-ink-500">
            <span>Owner</span>
            <select
              value={date.owner_user_id || ''}
              disabled={pending}
              onChange={(e) =>
                run(
                  () => setDateOwnerAction({ dateId: date.id, ownerUserId: e.target.value || null }),
                  'Owner updated.'
                )
              }
              className="max-w-[9rem] truncate rounded-md border-0 bg-transparent py-0 pl-0 pr-5 text-xs font-medium text-ink-800 focus:outline-none focus:ring-0 disabled:opacity-50"
            >
              <option value="">Unassigned</option>
              {ownerOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {trailing}
        </div>
      )}

      {expanded && open && (
        <RemindersPanel
          dateId={date.id}
          reminders={reminders}
          pending={pending}
          onAdd={(payload) => run(() => addDateReminderAction({ dateId: date.id, ...payload }), 'Reminder added.')}
          onRemove={(reminderId) =>
            run(() => removeDateReminderAction({ reminderId }), 'Reminder removed.')
          }
        />
      )}
    </div>
  );
}

function StatusPill({
  completed,
  acked,
  overdue,
  dueSoon,
  dUntil,
}: {
  completed: boolean;
  acked: boolean;
  overdue: boolean;
  dueSoon: boolean;
  dUntil: number;
}) {
  let cls = 'bg-ink-100 text-ink-600';
  let text = dUntil >= 0 ? `in ${dUntil}d` : `${Math.abs(dUntil)}d ago`;
  if (completed) {
    cls = 'bg-emerald-50 text-emerald-700';
    text = 'Done';
  } else if (overdue) {
    cls = 'bg-rose-50 text-rose-700';
    text = `Overdue ${Math.abs(dUntil)}d`;
  } else if (acked) {
    cls = 'bg-amber-50 text-amber-800';
    text = 'Acknowledged';
  } else if (dueSoon) {
    cls = 'bg-amber-50 text-amber-800';
    text = dUntil === 0 ? 'Due today' : `Due in ${dUntil}d`;
  }
  return <span className={'chip-xs ' + cls}>{text}</span>;
}

function RemindersPanel({
  reminders,
  pending,
  onAdd,
  onRemove,
}: {
  dateId: string;
  reminders: DeadlineDate['reminders'];
  pending: boolean;
  onAdd: (payload: {
    offsetDays: number;
    channels: Channel[];
    audience: Audience;
    escalate: boolean;
    atTime?: string | null;
    customMessage?: string | null;
    customLabel?: string | null;
    recipientEmail?: string | null;
  }) => void;
  onRemove: (reminderId: string) => void;
}) {
  const [offset, setOffset] = useState(3);
  const [channels, setChannels] = useState<Channel[]>(['email', 'in_app']);
  const [audience, setAudience] = useState<Audience>('staff');
  const [escalate, setEscalate] = useState(true);
  const [atTime, setAtTime] = useState('09:00');
  const [customLabel, setCustomLabel] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [specificEmail, setSpecificEmail] = useState('');

  const toggleChannel = (c: Channel) =>
    setChannels((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));

  return (
    <div className="mt-2 rounded-xl border border-ink-200 bg-ink-50/60 p-3 text-xs">
      {(reminders || []).length > 0 && (
        <ul className="mb-2.5 space-y-1.5">
          {(reminders || []).map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-2 rounded-md border border-ink-200 bg-white px-2.5 py-1.5"
            >
              <span className="text-ink-700">
                {r.offset_days}d before · {(r.channels || []).join(', ')} · {r.audience}
                {r.escalate ? ' · escalates' : ''}
              </span>
              <button
                type="button"
                disabled={pending}
                onClick={() => onRemove(r.id)}
                className="shrink-0 font-medium text-ink-400 transition hover:text-rose-600 disabled:opacity-50"
                aria-label="Remove reminder"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5">
          <span className="font-medium text-ink-500">Days before</span>
          <input
            type="number"
            min={0}
            max={60}
            value={offset}
            onChange={(e) => setOffset(Number(e.target.value))}
            className="w-14 rounded-md border border-ink-200 bg-white px-1.5 py-1 text-ink-800 transition focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-200"
          />
        </label>
        <div className="flex items-center gap-1">
          {CHANNELS.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => toggleChannel(c.value)}
              aria-pressed={channels.includes(c.value)}
              className={
                'rounded-md border px-2 py-1 font-medium transition ' +
                (channels.includes(c.value)
                  ? 'border-ink-900 bg-ink-900 text-white'
                  : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-50')
              }
            >
              {c.label}
            </button>
          ))}
        </div>
        <select
          value={audience}
          onChange={(e) => setAudience(e.target.value as Audience)}
          className="rounded-md border border-ink-200 bg-white px-1.5 py-1 text-ink-800 transition focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-200"
        >
          {AUDIENCES.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5">
          <span className="font-medium text-ink-500">At</span>
          <input
            type="time"
            value={atTime}
            onChange={(e) => setAtTime(e.target.value)}
            className="rounded-md border border-ink-200 bg-white px-1.5 py-1 text-ink-800 transition focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-200"
          />
        </label>
        <label className="flex items-center gap-1.5 font-medium text-ink-600">
          <input
            type="checkbox"
            checked={escalate}
            onChange={(e) => setEscalate(e.target.checked)}
            className="accent-ink-900"
          />
          Escalate
        </label>
      </div>

      {audience === 'specific' && (
        <input
          type="email"
          value={specificEmail}
          onChange={(e) => setSpecificEmail(e.target.value)}
          placeholder="Who to remind (email)"
          className="mt-2 w-full rounded-md border border-ink-200 bg-white px-2 py-1 text-ink-800 transition focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-200"
        />
      )}

      <input
        type="text"
        value={customLabel}
        onChange={(e) => setCustomLabel(e.target.value)}
        placeholder="Subject (optional) — defaults to the date name"
        className="mt-2 w-full rounded-md border border-ink-200 bg-white px-2 py-1 text-ink-800 transition focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-200"
      />
      <textarea
        value={customMessage}
        onChange={(e) => setCustomMessage(e.target.value)}
        placeholder="What the reminder should say (optional) — leave blank for the default"
        rows={2}
        className="mt-2 w-full rounded-md border border-ink-200 bg-white px-2 py-1 text-ink-800 transition focus:border-ink-500 focus:outline-none focus:ring-2 focus:ring-ink-200"
      />

      <div className="mt-2 flex justify-end">
        <button
          type="button"
          disabled={
            pending ||
            channels.length === 0 ||
            (audience === 'specific' && !specificEmail.includes('@'))
          }
          onClick={() =>
            onAdd({
              offsetDays: offset,
              channels,
              audience,
              escalate,
              atTime,
              customLabel: customLabel || null,
              customMessage: customMessage || null,
              recipientEmail: audience === 'specific' ? specificEmail : null,
            })
          }
          className="btn-xs-solid"
        >
          {pending ? 'Working…' : 'Add reminder'}
        </button>
      </div>
    </div>
  );
}
