import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Pressable,
  SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { useRealtorDeals } from '@/lib/queries';
import { dealTerms, dealValueLabel, phaseLabelFor } from '@/lib/dealKind';
import { SkeletonRow } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { Initials, Pill } from '@/components/ui';

/**
 * Every deal the realtor works — their firm's, plus deals at other firms they
 * were added to (shown with a "Guest" tag). Tapping a row opens the deal.
 */
export default function RealtorClientsScreen() {
  const { userProfile, user } = useAuth();
  const { colors } = useTheme();
  const { data: deals, refetch, isRefetching } = useRealtorDeals(
    userProfile?.firm_id,
    user?.id,
    userProfile?.email || user?.email || null
  );

  // Law-firm attorneys start deals (their client is the referring realtor);
  // brokerages invite buyers/sellers. Same screen, correct flow for each.
  const isLawFirm = (userProfile as any)?.firm_type === 'law_firm';
  const ctaLabel = isLawFirm ? 'Start a deal' : 'Invite a client';
  const ctaIcon = isLawFirm ? 'briefcase' : 'person-add';
  const ctaRoute = isLawFirm ? '/(realtor)/start-deal' : '/(realtor)/invite';
  const emptyBody = isLawFirm
    ? 'Start your first deal - add the referring realtor and their client, and it will show up here right away.'
    : 'Invite your first client - a buyer, seller, tenant or landlord - and their deal will show up here right away.';

  if (deals === undefined) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View>
          <SkeletonRow withChip />
          <SkeletonRow withChip />
          <SkeletonRow withChip />
          <SkeletonRow withChip />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={deals}
        keyExtractor={(item: any) => item.id}
        contentContainerStyle={deals.length === 0 ? styles.emptyContainer : { paddingBottom: 24 }}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          deals.length > 0 ? (
            <Pressable
              onPress={() => router.push(ctaRoute as any)}
              style={({ pressed }) => [styles.cta, { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 }]}
            >
              <Ionicons name={ctaIcon as any} size={16} color="#fff" />
              <Text style={styles.ctaText}>{ctaLabel}</Text>
            </Pressable>
          ) : null
        }
        ListEmptyComponent={
          <EmptyState
            icon="briefcase-outline"
            title="No deals yet"
            body={emptyBody}
            ctaLabel={ctaLabel}
            ctaIcon={ctaIcon as any}
            onCtaPress={() => router.push(ctaRoute as any)}
          />
        }
        renderItem={({ item, index }) => (
          <DealRow
            deal={item}
            first={index === 0}
            last={index === deals.length - 1}
            onPress={() => router.push(`/(realtor)/clients/${item.id}` as any)}
          />
        )}
      />
    </SafeAreaView>
  );
}

function DealRow({
  deal,
  onPress,
  first,
  last,
}: {
  deal: any;
  onPress: () => void;
  first: boolean;
  last: boolean;
}) {
  const { colors } = useTheme();
  const typeLabel = dealTerms(deal).typeLabel;
  const title = deal.client?.full_name || deal.name || deal.client?.email || typeLabel;
  const sub = [
    typeLabel,
    deal.client?.full_name && deal.name ? deal.name : null,
    dealValueLabel(deal),
    'Updated ' + new Date(deal.updated_at || deal.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderTopLeftRadius: first ? 16 : 0,
          borderTopRightRadius: first ? 16 : 0,
          borderBottomLeftRadius: last ? 16 : 0,
          borderBottomRightRadius: last ? 16 : 0,
          borderTopWidth: first ? StyleSheet.hairlineWidth : 0,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Initials name={title} size={38} color={colors.primary} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>
          {sub}
        </Text>
        <View style={styles.pills}>
          <Pill label={phaseLabelFor(deal.phase, deal)} tone={deal.phase === 'closed' ? 'green' : 'neutral'} />
          {deal.isGuest ? <Pill label="Guest" tone="blue" /> : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  emptyContainer: { flex: 1, justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  rowSub: { fontSize: 13, marginTop: 2 },
  pills: { flexDirection: 'row', gap: 6, marginTop: 8 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    margin: 16,
    paddingVertical: 12,
    borderRadius: 12,
  },
  ctaText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
