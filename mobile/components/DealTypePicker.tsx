import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useTheme } from '@/lib/theme';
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
 * whose side we're on — the phone twin of the web DealTypePicker. Changing
 * the property class clears a property type that belongs to the other class.
 */
export function DealTypePicker({
  value,
  onChange,
}: {
  value: DealTypeValue;
  onChange: (next: DealTypeValue) => void;
}) {
  const { colors } = useTheme();
  const lease = value.transaction_type === 'lease';
  const set = (patch: Partial<DealTypeValue>) => {
    const next: DealTypeValue = { ...value, ...patch };
    if (patch.property_class && patch.property_class !== value.property_class) next.property_type = null;
    onChange(next);
  };

  return (
    <View>
      <Segment
        label="Property"
        value={value.property_class}
        options={[
          { id: 'residential', label: 'Residential' },
          { id: 'commercial', label: 'Commercial' },
        ]}
        onChange={(id) => set({ property_class: id as PropertyClass })}
        colors={colors}
      />
      <Segment
        label="Deal"
        value={value.transaction_type}
        options={[
          { id: 'sale', label: 'Sale' },
          { id: 'lease', label: 'Lease' },
        ]}
        onChange={(id) => set({ transaction_type: id as TransactionType })}
        colors={colors}
      />
      <Segment
        label="Your client is the"
        value={value.kind}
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
        colors={colors}
      />
      {value.property_class === 'commercial' ? (
        <View style={{ marginTop: 14 }}>
          <Text style={[s.label, { color: colors.textSecondary }]}>Property type (optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {COMMERCIAL_PROPERTY_TYPES.map((t) => {
              const on = value.property_type === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => set({ property_type: on ? null : t.id })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[
                    s.chip,
                    {
                      borderColor: on ? colors.primary : colors.border,
                      backgroundColor: on ? colors.primary : colors.surface,
                    },
                  ]}
                >
                  <Text style={{ color: on ? '#FFFFFF' : colors.text, fontSize: 13, fontWeight: '600' }}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function Segment({
  label,
  value,
  options,
  onChange,
  colors,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={[s.label, { color: colors.textSecondary }]}>{label}</Text>
      <View style={s.segment} accessibilityRole="radiogroup">
        {options.map((o) => {
          const on = o.id === value;
          return (
            <Pressable
              key={o.id}
              onPress={() => onChange(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[
                s.segBtn,
                {
                  borderColor: on ? colors.primary : colors.border,
                  backgroundColor: on ? colors.primary : colors.surface,
                },
              ]}
            >
              <Text style={{ color: on ? '#FFFFFF' : colors.text, fontSize: 14, fontWeight: '600' }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  segment: { flexDirection: 'row', gap: 8 },
  segBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  chips: { gap: 8, paddingRight: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
});
