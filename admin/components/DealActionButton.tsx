'use client';

/**
 * Opens one of the deal dialogs (phase, house, date, financials, people…)
 * owned by ClientDetailActions in headless mode. Lets each card on the deal
 * workspace carry its own "+ Add" instead of one big grid of action tiles.
 */
export type DealAction =
  | 'phase'
  | 'house'
  | 'date'
  | 'docusign'
  | 'attorney'
  | 'message'
  | 'alert'
  | 'financials'
  | 'participant'
  | 'mass_invite'
  | 'under_contract'
  | 'new_deal';

export function openDealAction(action: DealAction) {
  window.dispatchEvent(new CustomEvent('rp:deal-action', { detail: action }));
}

export function DealActionButton({
  action,
  children,
  className = 'btn-secondary px-3 py-1.5 text-xs',
  title,
}: {
  action: DealAction;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <button type="button" className={className} title={title} onClick={() => openDealAction(action)}>
      {children}
    </button>
  );
}
