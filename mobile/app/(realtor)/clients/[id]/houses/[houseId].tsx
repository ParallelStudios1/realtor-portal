import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  Pressable,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, router, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { supabase } from '@/lib/supabase';
import { useHouse, useSearch, useHouseRating } from '@/lib/queries';
import {
  useUpdateHouseStatus,
  useLogActivity,
} from '@/lib/mutations';
import { formatHouseStatus, HOUSE_STATUSES } from '@/lib/houseStatus';
import { Stars } from '@/components/Stars';
import { FmlsDisclaimer } from '@/components/FmlsDisclaimer';
import type { HouseStatus } from '@/lib/database.types';
import {
  commercialDetailRows,
  dealTerms,
  dealType,
  defaultRentBasis,
  formatRent,
  leaseTypeLabel,
  phaseLabelFor,
  propertyFacts,
} from '@/lib/dealKind';

/**
 * Property detail (realtor side) - a home, a commercial building, a space or
 * a rental, worded for the deal.
 *
 * Realtor can:
 *   - Edit the property (same form as Add, prefilled)
 *   - Change status (interested → tour_requested → toured → offered/passed)
 *   - When status flips to 'toured': a "Request Feedback" button shows.
 *     Tapping it logs an activity → client gets a push notification → client
 *     opens their version of this screen and sees the rating prompt.
 *   - Read the rating once submitted.
 */
export default function RealtorHouseDetailScreen() {
  const { id: searchId, houseId } = useLocalSearchParams<{ id: string; houseId: string }>();
  const { user, userProfile } = useAuth();
  const { colors } = useTheme();

  const { data: house, isLoading, refetch } = useHouse(houseId);
  const { data: search, refetch: refetchSearch } = useSearch(searchId);
  const { data: rating } = useHouseRating(houseId, search?.client_id);

  const updateStatus = useUpdateHouseStatus();
  const logActivity = useLogActivity();

  const [working, setWorking] = useState(false);

  if (isLoading || !house || !search) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 60 }} />
      </SafeAreaView>
    );
  }

  const setStatus = async (next: HouseStatus) => {
    if (next === house.status) return;
    if (!userProfile?.firm_id || !user?.id) return;
    setWorking(true);
    try {
      await updateStatus.mutateAsync({ houseId: house.id, status: next });
      await logActivity.mutateAsync({
        searchId: house.search_id,
        firmId: userProfile.firm_id,
        actorId: user.id,
        action: 'updated',
        target: `${house.address} status`,
        metadata: { from: house.status, to: next },
      });
      await refetch();
    } catch (e: any) {
      Alert.alert('Could not update status', e.message ?? String(e));
    } finally {
      setWorking(false);
    }
  };

  // Confirm the client's proposed home (or set this as the agreed home). Routed
  // through the deal-id agree-house API: staff confirm agrees the home, clears
  // the proposal, and auto-advances the deal to awaiting_offer.
  const confirmHome = async () => {
    setWorking(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const apiBase = (
        (process.env.EXPO_PUBLIC_API_URL as string | undefined) ||
        'https://realtorportal.parallelstudios.co'
      ).replace(/\/$/, '');
      const r = await fetch(`${apiBase}/api/deals/${house.search_id}/agree-house`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ house_id: house.id }),
      });
      const json = await r.json().catch(() => null);
      if (!r.ok || !json?.ok) throw new Error(json?.error || `Failed (HTTP ${r.status}).`);
      // Refetch BOTH the house and the deal - the confirm updates the deal
      // (offer_house_id, clears the proposal, advances phase), so without
      // refetching the deal the "Confirm this home" banner would never clear.
      await Promise.all([refetch(), refetchSearch()]);
      Alert.alert(
        'Confirmed',
        terms.Property + ' locked in - the deal moved to ' + phaseLabelFor('awaiting_offer', flavor) + '.'
      );
    } catch (e: any) {
      Alert.alert('Could not confirm', e.message ?? String(e));
    } finally {
      setWorking(false);
    }
  };

  const flavor: any = search;
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const rent = t.lease ? formatRent((house as any).lease_rate, (house as any).lease_rate_basis || defaultRentBasis(flavor)) : null;
  const facts = propertyFacts(house as any, flavor, { price: false });
  const details = commercialDetailRows(house as any, flavor);

  const clientProposedThis =
    (search as any)?.house_proposed_house_id === house.id &&
    !(search as any)?.house_agreed_at;
  const pastOffer = ['offer_made', 'counter_offer', 'under_contract', 'closing', 'closed'].includes(
    (search as any)?.phase
  );
  const isAgreedHome =
    (search as any)?.offer_house_id === house.id && (!!(search as any)?.house_agreed_at || pastOffer);

  const requestFeedback = async () => {
    if (!userProfile?.firm_id || !user?.id) return;
    setWorking(true);
    try {
      // Just log an activity. The client UI shows a rating prompt whenever
      // house.status === 'toured' and there's no rating yet - no DB placeholder
      // needed. Activity row is what drives the push notification.
      await logActivity.mutateAsync({
        searchId: house.search_id,
        firmId: userProfile.firm_id,
        actorId: user.id,
        action: 'requested feedback on',
        target: house.address,
      });
      Alert.alert('Sent', 'Your client got a notification asking for feedback.');
    } catch (e: any) {
      Alert.alert('Could not send', e.message ?? String(e));
    } finally {
      setWorking(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <Tabs.Screen options={{ title: terms.Property }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {house.photo_url ? (
          <Image source={{ uri: house.photo_url }} style={styles.photo} contentFit="cover" />
        ) : (
          <View style={[styles.photoPlaceholder, { backgroundColor: colors.surface }]}>
            <Ionicons name={t.commercial ? 'business-outline' : 'home-outline'} size={40} color={colors.textSecondary} />
          </View>
        )}

        <View style={styles.body}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <Text style={[styles.address, { color: colors.text, flex: 1 }]}>{house.address}</Text>
            <Pressable
              onPress={() => router.push(`/(realtor)/clients/${searchId}/add-house?houseId=${house.id}` as any)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={'Edit ' + terms.property}
              style={[styles.editBtn, { borderColor: colors.border }]}
            >
              <Ionicons name="create-outline" size={15} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>Edit</Text>
            </Pressable>
          </View>

          {clientProposedThis && (
            <View style={styles.confirmBanner}>
              <Text style={styles.confirmTitle}>Client picked this {terms.property}</Text>
              <Text style={styles.confirmBody}>
                Your client wants this {terms.property}. Confirm to lock it in and move the deal to{' '}
                {phaseLabelFor('awaiting_offer', flavor)}.
              </Text>
              <Pressable
                onPress={confirmHome}
                disabled={working}
                style={[styles.confirmBtn, working && { opacity: 0.6 }]}
              >
                <Text style={styles.confirmBtnText}>
                  {working ? 'Confirming…' : 'Confirm this ' + terms.property}
                </Text>
              </Pressable>
            </View>
          )}
          {isAgreedHome && (
            <View style={styles.agreedBanner}>
              <Text style={styles.agreedText}>Agreed {terms.property} for this deal</Text>
            </View>
          )}

          {t.lease ? (
            rent ? (
              <Text style={[styles.price, { color: colors.text }]}>
                {rent}
                {(house as any).lease_type ? ' ' + leaseTypeLabel((house as any).lease_type, true) : ''}
              </Text>
            ) : null
          ) : house.list_price ? (
            <Text style={[styles.price, { color: colors.text }]}>
              ${Number(house.list_price).toLocaleString()}
            </Text>
          ) : null}
          {facts.length > 0 ? (
            <Text style={[styles.specRow, { color: colors.textSecondary }]}>{facts.join(' · ')}</Text>
          ) : null}
          {details.length > 0 ? (
            <View style={[styles.detailGrid, { borderColor: colors.border }]}>
              {details.map((r) => (
                <View key={r.label} style={styles.detailCell}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{r.label}</Text>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600', marginTop: 2 }} numberOfLines={1}>
                    {r.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Home facts - filled by FMLS autofill or by hand (commercial
              properties show theirs in the grid above). */}
          {!t.commercial && ((house as any).year_built ||
            (house as any).lot_acres != null ||
            (house as any).annual_taxes != null ||
            (house as any).hoa_fee != null ||
            (house as any).mls_number) ? (
            <Text style={[styles.specRow, { color: colors.textSecondary }]}>
              {[
                (house as any).year_built ? `Built ${(house as any).year_built}` : null,
                (house as any).lot_acres != null ? `${(house as any).lot_acres} acres` : null,
                (house as any).annual_taxes != null
                  ? `Taxes $${Number((house as any).annual_taxes).toLocaleString()}/yr`
                  : null,
                (house as any).hoa_fee != null
                  ? `HOA $${Number((house as any).hoa_fee).toLocaleString()}${(house as any).hoa_frequency ? `/${String((house as any).hoa_frequency).toLowerCase()}` : ''}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          ) : null}
          {/* FMLS compliance: FMLS# prominent + content-last-updated. */}
          {(house as any).mls_number ? (
            <Text style={[styles.specRow, { color: colors.text, fontWeight: '700' }]}>
              FMLS# {(house as any).mls_number}
              {(house as any).fmls_updated_at
                ? `  ·  Listing content last updated ${new Date((house as any).fmls_updated_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
                : ''}
            </Text>
          ) : null}
          {(house as any).seller_realtor_name ? (
            <Text style={[styles.specRow, { color: colors.textSecondary }]}>
              Listed by {(house as any).seller_realtor_name}
              {(house as any).seller_realtor_firm
                ? ` · ${(house as any).seller_realtor_firm}`
                : ''}
            </Text>
          ) : null}

          {/* The notes/description - was never rendered on mobile before. */}
          {house.notes ? (
            <View style={[styles.actionBlock, { borderColor: colors.border }]}>
              <Text style={[styles.actionTitle, { color: colors.text }]}>Notes</Text>
              <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>
                {house.notes}
              </Text>
            </View>
          ) : null}

          {(house as any).mls_number ? (
            <FmlsDisclaimer
              textColor={colors.textSecondary}
              borderColor={colors.border}
            />
          ) : null}

          {house.listing_url ? (
            <Pressable
              onPress={() => Linking.openURL(house.listing_url!)}
              style={[styles.linkBtn, { borderColor: colors.primary }]}
            >
              <Text style={[styles.linkBtnText, { color: colors.primary }]}>
                Open Listing →
              </Text>
            </Pressable>
          ) : null}

          {/* Status changer */}
          <View style={[styles.actionBlock, { borderColor: colors.border }]}>
            <Text style={[styles.actionTitle, { color: colors.text }]}>Status</Text>
            <View style={styles.chipRow}>
              {HOUSE_STATUSES.map((s) => {
                const active = s === house.status;
                return (
                  <Pressable
                    key={s}
                    onPress={() => setStatus(s)}
                    disabled={working}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : 'transparent',
                        borderColor: colors.primary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? '#fff' : colors.primary },
                      ]}
                    >
                      {formatHouseStatus(s)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* If toured, allow feedback request */}
          {house.status === 'toured' && (
            <View style={[styles.actionBlock, { borderColor: colors.border }]}>
              <Text style={[styles.actionTitle, { color: colors.text }]}>Tour Feedback</Text>
              {rating && rating.stars >= 1 ? (
                <View style={{ marginTop: 12 }}>
                  <Stars value={rating.stars} size={28} />
                  {rating.notes ? (
                    <Text style={[styles.notesText, { color: colors.text, marginTop: 12 }]}>
                      "{rating.notes}"
                    </Text>
                  ) : (
                    <Text style={[styles.notesText, { color: colors.textSecondary, marginTop: 12 }]}>
                      No notes from the client.
                    </Text>
                  )}
                </View>
              ) : (
                <>
                  <Text style={[styles.helpText, { color: colors.textSecondary }]}>
                    Send your client a notification asking for a 1-5 rating on this {terms.property}.
                  </Text>
                  <Pressable
                    onPress={requestFeedback}
                    disabled={working}
                    style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  >
                    {working ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Request Feedback</Text>
                    )}
                  </Pressable>
                </>
              )}
            </View>
          )}

          <View style={{ height: 32 }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  photo: { width: '100%', height: 220 },
  photoPlaceholder: { width: '100%', height: 220, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 20 },
  address: { fontSize: 22, fontWeight: '700' },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 2,
  },
  detailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 6,
    paddingHorizontal: 6,
    marginTop: 12,
  },
  detailCell: { width: '50%', paddingHorizontal: 8, paddingVertical: 6 },
  confirmBanner: {
    marginTop: 14,
    borderWidth: 1.5,
    borderColor: '#FBBF24',
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    padding: 14,
  },
  confirmTitle: {
    fontSize: 13,
    fontWeight: '600',
        letterSpacing: 0,
    color: '#B45309',
  },
  confirmBody: { marginTop: 4, fontSize: 14, color: '#92400E', lineHeight: 20 },
  confirmBtn: {
    marginTop: 12,
    backgroundColor: '#0F172A',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  agreedBanner: {
    marginTop: 14,
    borderWidth: 1.5,
    borderColor: '#10B981',
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 12,
  },
  agreedText: { color: '#047857', fontWeight: '700', fontSize: 14 },
  price: { fontSize: 20, fontWeight: '700', marginTop: 12 },
  specRow: { fontSize: 13, marginTop: 4 },
  linkBtn: { borderWidth: 1, padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 16 },
  linkBtnText: { fontSize: 14, fontWeight: '600' },
  actionBlock: { borderWidth: 1, borderRadius: 12, padding: 16, marginTop: 24 },
  actionTitle: { fontSize: 16, fontWeight: '600' },
  helpText: { fontSize: 13, marginTop: 8, marginBottom: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '600' },
  notesText: { fontSize: 14, lineHeight: 20, fontStyle: 'italic' },
  primaryBtn: { paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginTop: 12 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
