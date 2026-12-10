import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Activity, User } from '@/lib/database.types';
import { formatRelativeTime } from '@/lib/format';
import { phaseLabelFor, type DealKind } from '@/lib/dealKind';
import { useTheme } from '@/lib/theme';

interface ActivityRowProps {
  activity: Activity;
  actor?: User;
  /** Deal kind, so phase names read right for listings ("Active · Listed"). */
  kind?: DealKind;
  last?: boolean;
}

/** Plain-English wording for a timeline entry (same as the web). */
export function describeActivity(
  action: string,
  target: string | null | undefined,
  kind?: DealKind
): { verb: string; target: string | null } {
  const t = target || null;
  switch (action) {
    case 'deal_created':
      return { verb: 'Started the deal', target: null };
    case 'phase_change':
    case 'phase_changed':
      return { verb: 'Moved to', target: t ? phaseLabelFor(t as any, kind ?? null) : null };
    case 'house_added':
      return { verb: 'Added a home', target: t };
    case 'house_agreed':
      return { verb: 'Agreed on', target: t };
    case 'buyer_added':
      return { verb: 'Added buyer', target: t };
    case 'seller_added':
      return { verb: 'Added seller', target: t };
    case 'participant_updated':
      return { verb: 'Updated', target: t };
    case 'important_date_added':
      return { verb: 'Added a date', target: t };
    case 'deadline_completed':
      return { verb: 'Done', target: t };
    case 'deadline_reopened':
      return { verb: 'Reopened', target: t };
    case 'document_uploaded':
    case 'uploaded':
      return { verb: 'Shared', target: t };
    case 'tour_requested':
      return { verb: 'Tour requested', target: t };
    case 'tour_confirmed':
      return { verb: 'Tour confirmed', target: t };
    case 'tour_declined':
      return { verb: 'Tour declined', target: t };
    case 'alert':
      return { verb: 'Alert sent', target: t };
    case 'deal_fell_through':
      return { verb: 'Deal fell through', target: t ? t.replace(/_/g, ' ') : null };
    default:
      return { verb: action.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), target: t };
  }
}

export function ActivityRow({ activity, actor, kind, last = false }: ActivityRowProps) {
  const { colors } = useTheme();
  const { verb, target } = describeActivity(activity.action, activity.target, kind);
  return (
    <View
      style={[
        styles.container,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: colors.border }]} />
      <View style={styles.content}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>
          {actor?.full_name ? <Text style={[styles.bold, { color: colors.text }]}>{actor.full_name} · </Text> : null}
          <Text style={[styles.bold, { color: colors.text }]}>{verb}</Text>
          {target ? ` ${target}` : ''}
        </Text>
        <Text style={[styles.time, { color: colors.textSecondary }]}>
          {formatRelativeTime(activity.created_at)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
  },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  content: {
    flex: 1,
    marginLeft: 10,
    justifyContent: 'center',
  },
  text: {
    fontSize: 14,
    lineHeight: 20,
  },
  bold: {
    fontWeight: '500',
  },
  time: {
    fontSize: 12,
    marginTop: 2,
  },
});
