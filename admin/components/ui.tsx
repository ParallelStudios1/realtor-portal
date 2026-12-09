import Link from 'next/link';
import { DEAL_PHASES, phaseLabelFor } from '@/lib/dealKind';

/**
 * Small, shared building blocks so every screen speaks the same visual
 * language: one card, one section header, one pill, one avatar, one phase
 * track. Server-safe (no hooks) — usable from server and client components.
 */

export function Section({
  id,
  title,
  count,
  action,
  description,
  children,
  flush = false,
  className = '',
}: {
  id?: string;
  title: React.ReactNode;
  count?: number | null;
  action?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  /** No inner padding — for edge-to-edge lists. */
  flush?: boolean;
  className?: string;
}) {
  return (
    <section
      id={id}
      className={
        'scroll-mt-24 rounded-2xl border border-ink-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ' +
        className
      }
    >
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-ink-900">
            {title}
            {typeof count === 'number' ? (
              <span className="ml-1.5 font-normal text-ink-400">{count}</span>
            ) : null}
          </h2>
          {description ? <p className="mt-0.5 text-sm text-ink-500">{description}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </div>
      <div className={flush ? '' : 'px-5 pb-5'}>{children}</div>
    </section>
  );
}

export function Pill({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'dark' | 'green' | 'amber' | 'red' | 'blue';
  className?: string;
}) {
  const t =
    tone === 'dark'
      ? 'bg-ink-900 text-white'
      : tone === 'green'
        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15'
        : tone === 'amber'
          ? 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20'
          : tone === 'red'
            ? 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/15'
            : tone === 'blue'
              ? 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/15'
              : 'bg-ink-100 text-ink-700';
  return (
    <span
      className={
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ' +
        t +
        ' ' +
        className
      }
    >
      {children}
    </span>
  );
}

export function initialsOf(s: string | null | undefined): string {
  if (!s) return '?';
  const parts = s.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return (parts[0]?.[0] || '?').toUpperCase() + (parts[1]?.[0] || '').toUpperCase();
}

export function Avatar({
  name,
  size = 36,
  color,
}: {
  name: string | null | undefined;
  size?: number;
  color?: string | null;
}) {
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.36)),
        backgroundColor: color ? color + '1A' : '#F1F5F9',
        color: color || '#334155',
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

/**
 * Deal progress as one segmented bar. Done steps fill with the firm color,
 * the current step is labeled; full labels appear on wide screens.
 */
export function PhaseTrack({
  phase,
  kind,
  accent = '#0F172A',
  showLabels = true,
}: {
  phase: string | null | undefined;
  kind: string | null | undefined;
  accent?: string;
  showLabels?: boolean;
}) {
  const idx = Math.max(0, DEAL_PHASES.indexOf((phase || 'searching') as any));
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-semibold text-ink-900">{phaseLabelFor(phase, kind as any)}</span>
        <span className="text-xs text-ink-500">
          Step {idx + 1} of {DEAL_PHASES.length}
        </span>
      </div>
      <div className="mt-2.5 flex gap-1" aria-hidden>
        {DEAL_PHASES.map((p, i) => (
          <span
            key={p}
            className="h-1.5 flex-1 rounded-full"
            style={{ backgroundColor: i <= idx ? accent : '#E2E8F0', opacity: i < idx ? 0.55 : 1 }}
          />
        ))}
      </div>
      {showLabels ? (
        <div className="mt-2 hidden gap-1 lg:flex">
          {DEAL_PHASES.map((p, i) => (
            <span
              key={p}
              className={
                'flex-1 truncate text-[11px] ' +
                (i === idx ? 'font-semibold text-ink-900' : i < idx ? 'text-ink-500' : 'text-ink-400')
              }
            >
              {phaseLabelFor(p, kind as any)}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function KeyValue({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt className="text-ink-500">{label}</dt>
      <dd className="text-right font-medium text-ink-900">{value}</dd>
    </div>
  );
}

export function money(v: number | string | null | undefined): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

export function TextLink({
  href,
  children,
  external = false,
}: {
  href: string;
  children: React.ReactNode;
  external?: boolean;
}) {
  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm font-medium text-ink-900 underline decoration-ink-300 underline-offset-4 hover:decoration-ink-900"
      >
        {children}
      </a>
    );
  }
  return (
    <Link
      href={href}
      className="text-sm font-medium text-ink-900 underline decoration-ink-300 underline-offset-4 hover:decoration-ink-900"
    >
      {children}
    </Link>
  );
}

export function roleLabel(role: string | null | undefined): string {
  switch (role) {
    case 'co_realtor':
      return 'Co-realtor';
    case 'title_agent':
      return 'Title agent';
    case 'mortgage_broker':
      return 'Mortgage broker';
    case null:
    case undefined:
    case '':
      return 'Party';
    default:
      return role.charAt(0).toUpperCase() + role.slice(1).replace(/_/g, ' ');
  }
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="mb-2 inline-flex items-center gap-1 text-sm text-ink-500 transition-colors hover:text-ink-900"
          >
            <span aria-hidden>←</span> {back.label}
          </Link>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight text-ink-900 sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Stat({
  label,
  value,
  href,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  href?: string;
  hint?: React.ReactNode;
}) {
  const body = (
    <>
      <div className="text-sm text-ink-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-ink-900">{value}</div>
      {hint ? <div className="mt-1 text-xs text-ink-500">{hint}</div> : null}
    </>
  );
  return href ? (
    <Link href={href} className="card-interactive block p-4">
      {body}
    </Link>
  ) : (
    <div className="surface p-4">{body}</div>
  );
}

/** Deal display name: the client, else the deal's own name, else its kind. */
export function dealTitle(d: {
  name?: string | null;
  kind?: string | null;
  client?: { full_name?: string | null; email?: string | null } | null;
}): string {
  return (
    d.client?.full_name ||
    d.name ||
    d.client?.email ||
    (d.kind === 'seller' ? 'Listing' : 'Purchase')
  );
}
