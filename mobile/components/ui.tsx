import React from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';
import { DEAL_PHASES, phaseLabelFor, type DealFlavor } from '@/lib/dealKind';

/**
 * The phone's building blocks, matching the web app: one card, one section
 * header, one pill, one button, one row, one phase track. Screens compose
 * these instead of styling every card by hand.
 */

export const ink = {
  50: '#F8FAFC',
  100: '#F1F5F9',
  200: '#E2E8F0',
  300: '#CBD5E1',
  400: '#94A3B8',
  500: '#64748B',
  600: '#475569',
  700: '#334155',
  800: '#1E293B',
  900: '#0F172A',
};

/** A white card with a hairline border and an optional header row. */
export function Card({
  title,
  count,
  actionLabel,
  onAction,
  right,
  description,
  children,
  flush = false,
  style,
}: {
  title?: string;
  count?: number | null;
  actionLabel?: string;
  onAction?: () => void;
  /** Custom header content on the right (instead of a single action). */
  right?: React.ReactNode;
  description?: string;
  children?: React.ReactNode;
  /** No inner padding below the header — for edge-to-edge lists. */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View style={[s.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}>
      {title ? (
        <View style={s.cardHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[s.cardTitle, { color: colors.text }]} numberOfLines={1}>
              {title}
              {typeof count === 'number' ? <Text style={s.cardCount}>{'  ' + count}</Text> : null}
            </Text>
            {description ? (
              <Text style={[s.cardDesc, { color: colors.textSecondary }]}>{description}</Text>
            ) : null}
          </View>
          {right}
          {!right && actionLabel && onAction ? (
            <Button label={actionLabel} onPress={onAction} variant="secondary" size="sm" />
          ) : null}
        </View>
      ) : null}
      <View style={flush ? undefined : s.cardBody}>{children}</View>
    </View>
  );
}

type Tone = 'neutral' | 'dark' | 'green' | 'amber' | 'red' | 'blue';
const TONES: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: ink[100], fg: ink[700] },
  dark: { bg: ink[900], fg: '#FFFFFF' },
  green: { bg: '#ECFDF5', fg: '#047857' },
  amber: { bg: '#FFFBEB', fg: '#92400E' },
  red: { bg: '#FFF1F2', fg: '#BE123C' },
  blue: { bg: '#F0F9FF', fg: '#0369A1' },
};

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const t = TONES[tone];
  return (
    <View style={[s.pill, { backgroundColor: t.bg }]}>
      <Text style={[s.pillText, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const off = disabled || loading;
  const bg =
    variant === 'primary' ? colors.primary : variant === 'danger' ? '#FFFFFF' : variant === 'secondary' ? '#FFFFFF' : 'transparent';
  const fg = variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? '#BE123C' : colors.text;
  const border = variant === 'secondary' ? colors.border : variant === 'danger' ? '#FECDD3' : 'transparent';
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      style={({ pressed }) => [
        size === 'sm' ? s.btnSm : s.btn,
        { backgroundColor: bg, borderColor: border, opacity: off ? 0.5 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <View style={s.btnInner}>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 14 : 16} color={fg} /> : null}
          <Text style={[size === 'sm' ? s.btnTextSm : s.btnText, { color: fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** A tappable list row: optional leading icon, title, subtitle, trailing. */
export function Row({
  icon,
  title,
  subtitle,
  trailing,
  onPress,
  last = false,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string | null;
  trailing?: React.ReactNode;
  onPress?: () => void;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const body = (
    <View style={[s.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
      {icon ? (
        <View style={s.rowIcon}>
          <Ionicons name={icon} size={17} color={ink[500]} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.rowTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[s.rowSub, { color: colors.textSecondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {onPress && !trailing ? <Ionicons name="chevron-forward" size={16} color={ink[300]} /> : null}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

/** Deal progress as one segmented bar, with the current step named. */
export function PhaseTrack({
  phase,
  flavor,
  accent,
}: {
  phase: string | null | undefined;
  /** The deal row (kind + transaction_type + property_class). */
  flavor: DealFlavor;
  accent?: string;
}) {
  const { colors } = useTheme();
  const color = accent || colors.primary;
  const idx = Math.max(0, (DEAL_PHASES as readonly string[]).indexOf(phase || 'searching'));
  return (
    <View>
      <View style={s.trackHead}>
        <Text style={[s.trackLabel, { color: colors.text }]}>{phaseLabelFor(phase as any, flavor)}</Text>
        <Text style={[s.trackStep, { color: colors.textSecondary }]}>
          Step {idx + 1} of {DEAL_PHASES.length}
        </Text>
      </View>
      <View style={s.track}>
        {DEAL_PHASES.map((p, i) => (
          <View
            key={p}
            style={[s.trackSeg, { backgroundColor: i <= idx ? color : ink[200], opacity: i < idx ? 0.55 : 1 }]}
          />
        ))}
      </View>
    </View>
  );
}

export function initialsOf(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}

export function Initials({ name, size = 36, color }: { name: string | null | undefined; size?: number; color?: string }) {
  const c = color || ink[700];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c + '1A',
      }}
    >
      <Text style={{ color: c, fontWeight: '600', fontSize: Math.max(11, Math.round(size * 0.36)) }}>{initialsOf(name)}</Text>
    </View>
  );
}

export function money(v: number | string | null | undefined): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

const s = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: '600' },
  cardCount: { color: ink[400], fontWeight: '400' },
  cardDesc: { fontSize: 13, marginTop: 2 },
  cardBody: { paddingHorizontal: 16, paddingBottom: 14 },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillText: { fontSize: 12, fontWeight: '500' },
  btn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSm: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  btnText: { fontSize: 15, fontWeight: '600' },
  btnTextSm: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: ink[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { fontSize: 15, fontWeight: '500' },
  rowSub: { fontSize: 13, marginTop: 2 },
  trackHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  trackLabel: { fontSize: 15, fontWeight: '600' },
  trackStep: { fontSize: 12 },
  track: { flexDirection: 'row', gap: 4, marginTop: 10 },
  trackSeg: { flex: 1, height: 6, borderRadius: 3 },
});
