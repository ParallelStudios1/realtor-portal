import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, type StyleProp, type ViewStyle } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';

/** A picked day as YYYY-MM-DD in the phone's own time zone. */
export function ymd(d: Date): string {
  const pad = (n: number) => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/** "2027-03-01" → a local Date at noon (no time-zone day shift). */
function fromYmd(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * A date field: tap to pick (inline calendar on iOS, the system dialog on
 * Android), x to clear. The value is a YYYY-MM-DD string ('' when empty), the
 * same shape the server takes - no typing dates by hand.
 */
export function DateField({
  label,
  value,
  onChange,
  hint,
  placeholder = 'Pick a date',
  style,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const picked = fromYmd(value);
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <Text style={[s.label, { color: colors.textSecondary }]}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable
          onPress={() => setOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={[s.field, { borderColor: colors.border, backgroundColor: colors.surface }]}
        >
          <Text style={{ color: picked ? colors.text : colors.textSecondary + '88', fontSize: 15 }} numberOfLines={1}>
            {picked ? picked.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : placeholder}
          </Text>
        </Pressable>
        {picked ? (
          <Pressable
            onPress={() => onChange('')}
            accessibilityRole="button"
            accessibilityLabel={'Clear ' + label}
            style={[s.clear, { borderColor: colors.border }]}
          >
            <Ionicons name="close" size={16} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <DateTimePicker
          value={picked || new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(e: DateTimePickerEvent, d?: Date) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (e.type === 'set' && d) onChange(ymd(d));
          }}
        />
      ) : null}
      {hint ? <Text style={[s.hint, { color: colors.textSecondary }]}>{hint}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  field: {
    flex: 1,
    minHeight: 40,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  clear: { width: 40, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 11, marginTop: 4 },
});
