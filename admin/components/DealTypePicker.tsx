'use client';

import { useState } from 'react';
import {
  COMMERCIAL_PROPERTY_TYPES,
  type DealSide,
  type PropertyClass,
  type TransactionType,
} from '@/lib/dealKind';

export type DealTypeValue = {
  kind: DealSide;
  transaction_type: TransactionType;
  property_class: PropertyClass;
  property_type: string | null;
};

export const DEFAULT_DEAL_TYPE: DealTypeValue = {
  kind: 'buyer',
  transaction_type: 'sale',
  property_class: 'residential',
  property_type: null,
};

/**
 * What kind of deal this is: residential or commercial, sale or lease, and
 * whose side we're on. Controlled when `value` is passed; otherwise it keeps
 * its own state. `withHiddenInputs` adds the four fields to a plain <form>.
 */
export function DealTypePicker({
  value,
  defaultValue,
  onChange,
  withHiddenInputs = false,
}: {
  value?: DealTypeValue;
  defaultValue?: Partial<DealTypeValue>;
  onChange?: (next: DealTypeValue) => void;
  withHiddenInputs?: boolean;
}) {
  const [inner, setInner] = useState<DealTypeValue>({ ...DEFAULT_DEAL_TYPE, ...(defaultValue || {}) });
  const v = value ?? inner;
  const lease = v.transaction_type === 'lease';

  function set(patch: Partial<DealTypeValue>) {
    const next: DealTypeValue = { ...v, ...patch };
    // Property types belong to a class; a residential type makes no sense on
    // a commercial deal and vice versa.
    if (patch.property_class && patch.property_class !== v.property_class) next.property_type = null;
    if (!value) setInner(next);
    onChange?.(next);
  }

  return (
    <div className="space-y-3">
      <Segment
        label="Property"
        value={v.property_class}
        options={[
          { id: 'residential', label: 'Residential' },
          { id: 'commercial', label: 'Commercial' },
        ]}
        onChange={(id) => set({ property_class: id as PropertyClass })}
      />
      <Segment
        label="Deal"
        value={v.transaction_type}
        options={[
          { id: 'sale', label: 'Sale' },
          { id: 'lease', label: 'Lease' },
        ]}
        onChange={(id) => set({ transaction_type: id as TransactionType })}
      />
      <Segment
        label="Your client is the"
        value={v.kind}
        options={
          lease
            ? [
                { id: 'buyer', label: 'Tenant' },
                { id: 'seller', label: 'Landlord' },
              ]
            : [
                { id: 'buyer', label: 'Buyer' },
                { id: 'seller', label: 'Seller' },
              ]
        }
        onChange={(id) => set({ kind: id as DealSide })}
      />
      {v.property_class === 'commercial' && (
        <label className="block">
          <span className="label">Property type (optional)</span>
          <select
            className="input mt-1.5"
            value={v.property_type || ''}
            onChange={(e) => set({ property_type: e.target.value || null })}
          >
            <option value="">Not sure yet</option>
            {COMMERCIAL_PROPERTY_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {withHiddenInputs && (
        <>
          <input type="hidden" name="kind" value={v.kind} />
          <input type="hidden" name="transaction_type" value={v.transaction_type} />
          <input type="hidden" name="property_class" value={v.property_class} />
          <input type="hidden" name="property_type" value={v.property_type || ''} />
        </>
      )}
    </div>
  );
}

function Segment({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
}) {
  return (
    <div>
      <span className="label">{label}</span>
      <div role="radiogroup" aria-label={label} className="mt-1.5 grid grid-cols-2 gap-2">
        {options.map((o) => {
          const on = o.id === value;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.id)}
              className={
                'rounded-lg border px-3 py-2 text-sm font-medium transition ' +
                (on
                  ? 'border-ink-900 bg-ink-900 text-white'
                  : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300 hover:bg-ink-50')
              }
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
