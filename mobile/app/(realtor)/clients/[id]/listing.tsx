import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { useHouses, useListingOffers, useSearch } from '@/lib/queries';
import {
  RENT_BASES,
  dealTerms,
  dealType,
  defaultRentBasis,
  formatRent,
  formatTerm,
  listingStatusLabel,
  listingStatusesFor,
  normalizeListingStatus,
  phaseLabelFor,
  propertyFacts,
  type DealFlavor,
} from '@/lib/dealKind';
import {
  OFFER_STATUSES,
  offerStatusLabel,
  useUpdateListing,
  useAddOffer,
  useUpdateOfferStatus,
  useDeleteOffer,
} from '@/lib/dealActions';
import { useToast } from '@/components/Toast';
import { humanError } from '@/lib/humanError';

/**
 * Seller / landlord listing management - mobile mirror of the web
 * SellerListingPanel: edit listing status / list price (asking rent on a
 * lease) / MLS number, log offers, LOIs, proposals or rental applications,
 * and update or delete them. Phase auto-advance (active → awaiting offer,
 * offer → offer received, accepted → under contract, sold / leased →
 * closed) happens in the database automatically.
 */

function money(n: number | null | undefined) {
  return n == null ? '-' : '$' + Number(n).toLocaleString();
}

const OFFER_TONE: Record<string, string> = {
  received: '#2563EB',
  countered: '#D97706',
  accepted: '#059669',
  rejected: '#E11D48',
  withdrawn: '#9CA3AF',
};

const FINANCING_RES = ['cash', 'conventional', 'fha', 'va', 'other'];
const FINANCING_COM = ['cash', 'conventional', 'sba', 'seller_financing', '1031_exchange', 'other'];

function financingLabel(f: string, commercial: boolean): string {
  switch (f) {
    case 'fha':
      return 'FHA';
    case 'va':
      return 'VA';
    case 'sba':
      return 'SBA';
    case 'conventional':
      return commercial ? 'Bank loan' : 'Conventional';
    case 'seller_financing':
      return 'Seller financing';
    case '1031_exchange':
      return '1031 exchange';
    default:
      return f.charAt(0).toUpperCase() + f.slice(1).replace(/_/g, ' ');
  }
}

export default function ListingScreen() {
  const { id: searchId } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const toast = useToast();

  const { data: houses, isLoading, refetch: refetchHouses } = useHouses(searchId);
  const { data: dealRow } = useSearch(searchId);
  const flavor: DealFlavor = (dealRow as any) ?? null;
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const statuses = listingStatusesFor(flavor);
  const offerNoun = terms.offer === 'LOI' ? 'LOI' : terms.offer;
  const offerAmount = (o: any) =>
    t.lease ? formatRent(o.amount, o.rate_basis || defaultRentBasis(flavor)) || '-' : money(o.amount);
  const { data: offers, refetch: refetchOffers } = useListingOffers(searchId);
  const updateListing = useUpdateListing();
  const addOffer = useAddOffer();
  const updateOfferStatus = useUpdateOfferStatus();
  const deleteOffer = useDeleteOffer();

  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [mlsDrafts, setMlsDrafts] = useState<Record<string, string>>({});
  const [busyHouse, setBusyHouse] = useState<string | null>(null);
  const [busyOffer, setBusyOffer] = useState<string | null>(null);

  // Add-offer form
  const [adding, setAdding] = useState(false);
  const [offerHouseId, setOfferHouseId] = useState('');
  const [amount, setAmount] = useState('');
  const [emd, setEmd] = useState('');
  const [buyer, setBuyer] = useState('');
  const [agent, setAgent] = useState('');
  const [financing, setFinancing] = useState('conventional');
  const [basis, setBasis] = useState<string | null>(null);
  const [term, setTerm] = useState('');
  const effectiveBasis =
    basis ||
    (houses ?? []).find((h: any) => h.id === (offerHouseId || (houses ?? [])[0]?.id))?.lease_rate_basis ||
    defaultRentBasis(flavor);

  const patchListing = async (
    houseId: string,
    patch: Parameters<typeof updateListing.mutateAsync>[0]['patch']
  ) => {
    if (!searchId) return;
    setBusyHouse(houseId);
    try {
      await updateListing.mutateAsync({ searchId, houseId, patch });
      await refetchHouses();
      toast.show('Listing updated.', { variant: 'success' });
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setBusyHouse(null);
    }
  };

  const submitOffer = async () => {
    if (!searchId) return;
    if (!amount || !Number(amount)) {
      toast.show(t.lease ? 'Enter the proposed rent.' : 'Enter the ' + offerNoun + ' amount.', { variant: 'error' });
      return;
    }
    try {
      await addOffer.mutateAsync({
        searchId,
        houseId: offerHouseId || (houses ?? [])[0]?.id || null,
        buyerName: buyer.trim() || null,
        buyerAgent: agent.trim() || null,
        amount: Number(amount),
        earnestMoney: emd ? Number(emd) : null,
        financing: t.lease ? null : financing,
        rateBasis: t.lease ? effectiveBasis : null,
        termMonths: t.lease && term ? Number(term) : null,
      });
      setAdding(false);
      setAmount('');
      setEmd('');
      setBuyer('');
      setAgent('');
      setTerm('');
      await refetchOffers();
      toast.show(terms.Offer + ' logged.', { variant: 'success' });
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    }
  };

  const setOfferStatus = async (offerId: string, status: string) => {
    if (!searchId) return;
    setBusyOffer(offerId);
    try {
      await updateOfferStatus.mutateAsync({ searchId, offerId, status });
      await refetchOffers();
      if (status === 'accepted') {
        toast.show(terms.Offer + ' accepted - deal moved to ' + phaseLabelFor('under_contract', flavor) + '.', {
          variant: 'success',
        });
      } else {
        toast.show(terms.Offer + ' marked ' + offerStatusLabel(status).toLowerCase() + '.', {
          variant: 'success',
        });
      }
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setBusyOffer(null);
    }
  };

  const removeOffer = (offerId: string) => {
    Alert.alert('Delete this ' + offerNoun + '?', 'This removes it from the deal history.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (!searchId) return;
          setBusyOffer(offerId);
          try {
            await deleteOffer.mutateAsync({ searchId, offerId });
            await refetchOffers();
          } catch (e: any) {
            toast.show(humanError(e), { variant: 'error' });
          } finally {
            setBusyOffer(null);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.background }]}>
      <View style={[s.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[s.headerTitle, { color: colors.text }]}>
          Listing and {terms.offers === 'LOIs' ? 'LOIs' : terms.offers}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        {isLoading ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
        ) : (houses ?? []).length === 0 ? (
          <Text style={{ color: colors.textSecondary, paddingTop: 24, textAlign: 'center' }}>
            No listing yet. Add the {t.lease ? terms.property + " you're leasing" : "property you're selling"} from the deal screen.
          </Text>
        ) : (
          (houses ?? []).map((h: any) => {
            const status = normalizeListingStatus(h.listing_status, flavor) || 'active';
            const asking = t.lease && h.lease_rate != null ? formatRent(h.lease_rate, h.lease_rate_basis || defaultRentBasis(flavor)) : null;
            const facts = propertyFacts(h, flavor, { price: false }).slice(0, 3);
            const hBasis = h.lease_rate_basis || defaultRentBasis(flavor);
            return (
              <View
                key={h.id}
                style={[s.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>
                  {h.address || 'Listing'}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {t.lease
                    ? asking
                      ? 'Asking ' + asking
                      : 'No asking rent yet'
                    : h.list_price != null
                      ? 'List ' + money(h.list_price)
                      : 'No list price yet'}
                  {facts.length > 0 ? ' · ' + facts.join(' · ') : ''}
                  {h.mls_number ? ' · MLS ' + h.mls_number : ''}
                  {status === 'sold' && h.sold_price ? ' · Sold ' + money(h.sold_price) : ''}
                </Text>

                <Text style={[s.label, { color: colors.textSecondary }]}>STATUS</Text>
                <View style={s.chipRow}>
                  {statuses.map((st) => {
                    const active = status === st.id;
                    return (
                      <Pressable
                        key={st.id}
                        disabled={busyHouse === h.id}
                        onPress={() => {
                          if (st.id === status) return;
                          patchListing(h.id, { listing_status: st.id });
                        }}
                        style={[
                          s.chip,
                          {
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active ? colors.primary + '14' : 'transparent',
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '600',
                            color: active ? colors.primary : colors.text,
                          }}
                        >
                          {st.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.label, { color: colors.textSecondary }]}>
                      {t.lease ? 'ASKING RENT ' + (RENT_BASES.find((b) => b.id === hBasis)?.short || '') : 'LIST PRICE'}
                    </Text>
                    <TextInput
                      defaultValue={
                        t.lease
                          ? h.lease_rate != null
                            ? String(h.lease_rate)
                            : ''
                          : h.list_price != null
                            ? String(h.list_price)
                            : ''
                      }
                      onChangeText={(v) => setPriceDrafts((d) => ({ ...d, [h.id]: v }))}
                      onBlur={() => {
                        const v = priceDrafts[h.id];
                        if (v === undefined) return;
                        const n = v.trim() ? Number(v.replace(/[^0-9.]/g, '')) : null;
                        if (n !== null && !Number.isFinite(n)) {
                          toast.show('Enter a number.', { variant: 'error' });
                          return;
                        }
                        if (t.lease) patchListing(h.id, { lease_rate: n, lease_rate_basis: hBasis });
                        else patchListing(h.id, { list_price: n });
                      }}
                      keyboardType={t.lease ? 'decimal-pad' : 'number-pad'}
                      placeholder="0"
                      placeholderTextColor={colors.textSecondary + '88'}
                      style={[s.input, { color: colors.text, borderColor: colors.border }]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.label, { color: colors.textSecondary }]}>MLS #</Text>
                    <TextInput
                      defaultValue={h.mls_number || ''}
                      onChangeText={(v) => setMlsDrafts((d) => ({ ...d, [h.id]: v }))}
                      onBlur={() => {
                        const v = mlsDrafts[h.id];
                        if (v === undefined) return;
                        patchListing(h.id, { mls_number: v.trim() || null });
                      }}
                      autoCapitalize="characters"
                      placeholder="e.g. 7412233"
                      placeholderTextColor={colors.textSecondary + '88'}
                      style={[s.input, { color: colors.text, borderColor: colors.border }]}
                    />
                  </View>
                </View>

                {busyHouse === h.id && (
                  <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} />
                )}
                <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 8 }}>
                  Status changes move the deal automatically - {listingStatusLabel('active', flavor)} opens{' '}
                  {phaseLabelFor('awaiting_offer', flavor)}, {listingStatusLabel(t.lease ? 'leased' : 'sold', flavor)} closes
                  the deal.
                </Text>
              </View>
            );
          })
        )}

        {/* Offers */}
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 18,
            marginBottom: 8,
          }}
        >
          <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600', letterSpacing: 0 }}>
            {terms.Offers.toUpperCase()} RECEIVED ({(offers ?? []).length})
          </Text>
          <Pressable onPress={() => setAdding((v) => !v)} hitSlop={8}>
            <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>
              {adding ? 'Cancel' : `+ Log ${terms.offer === 'application' || terms.offer === 'offer' ? 'an' : 'a'} ${offerNoun}`}
            </Text>
          </Pressable>
        </View>

        {adding && (
          <View style={[s.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {(houses ?? []).length > 1 && (
              <>
                <Text style={[s.label, { color: colors.textSecondary }]}>LISTING</Text>
                <View style={s.chipRow}>
                  {(houses ?? []).map((h: any) => {
                    const active = (offerHouseId || (houses ?? [])[0]?.id) === h.id;
                    return (
                      <Pressable
                        key={h.id}
                        onPress={() => setOfferHouseId(h.id)}
                        style={[
                          s.chip,
                          {
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active ? colors.primary + '14' : 'transparent',
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 12,
                            fontWeight: '600',
                            maxWidth: 180,
                            color: active ? colors.primary : colors.text,
                          }}
                        >
                          {h.address || terms.Property}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={[s.label, { color: colors.textSecondary }]}>
                  {t.lease ? 'PROPOSED RENT' : t.commercial ? 'LOI PRICE' : 'OFFER AMOUNT'}
                </Text>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType={t.lease ? 'decimal-pad' : 'number-pad'}
                  placeholder="0"
                  placeholderTextColor={colors.textSecondary + '88'}
                  style={[s.input, { color: colors.text, borderColor: colors.border }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.label, { color: colors.textSecondary }]}>
                  {t.lease ? 'DEPOSIT OFFERED' : 'EARNEST MONEY'}
                </Text>
                <TextInput
                  value={emd}
                  onChangeText={setEmd}
                  keyboardType="number-pad"
                  placeholder="0"
                  placeholderTextColor={colors.textSecondary + '88'}
                  style={[s.input, { color: colors.text, borderColor: colors.border }]}
                />
              </View>
            </View>
            {t.lease ? (
              <>
                <Text style={[s.label, { color: colors.textSecondary }]}>QUOTED</Text>
                <View style={s.chipRow}>
                  {RENT_BASES.map((b) => {
                    const active = effectiveBasis === b.id;
                    return (
                      <Pressable
                        key={b.id}
                        onPress={() => setBasis(b.id)}
                        style={[
                          s.chip,
                          {
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active ? colors.primary + '14' : 'transparent',
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '600', color: active ? colors.primary : colors.text }}>
                          {b.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={[s.label, { color: colors.textSecondary }]}>TERM (MONTHS)</Text>
                <TextInput
                  value={term}
                  onChangeText={setTerm}
                  keyboardType="number-pad"
                  placeholder={t.commercial ? '60' : '12'}
                  placeholderTextColor={colors.textSecondary + '88'}
                  style={[s.input, { color: colors.text, borderColor: colors.border }]}
                />
              </>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={[s.label, { color: colors.textSecondary }]}>
                  {t.lease ? (t.commercial ? 'TENANT (COMPANY)' : 'APPLICANT') : 'BUYER NAME'}
                </Text>
                <TextInput
                  value={buyer}
                  onChangeText={setBuyer}
                  placeholder={t.lease ? (t.commercial ? 'Company' : 'Applicant') : 'Buyer'}
                  placeholderTextColor={colors.textSecondary + '88'}
                  style={[s.input, { color: colors.text, borderColor: colors.border }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.label, { color: colors.textSecondary }]}>
                  {(t.lease ? "TENANT'S " : "BUYER'S ") + (t.commercial ? 'BROKER' : 'AGENT')}
                </Text>
                <TextInput
                  value={agent}
                  onChangeText={setAgent}
                  placeholder={t.commercial ? 'Broker' : 'Agent'}
                  placeholderTextColor={colors.textSecondary + '88'}
                  style={[s.input, { color: colors.text, borderColor: colors.border }]}
                />
              </View>
            </View>
            {!t.lease ? (
              <>
                <Text style={[s.label, { color: colors.textSecondary }]}>FINANCING</Text>
                <View style={s.chipRow}>
                  {(t.commercial ? FINANCING_COM : FINANCING_RES).map((f) => {
                    const active = financing === f;
                    return (
                      <Pressable
                        key={f}
                        onPress={() => setFinancing(f)}
                        style={[
                          s.chip,
                          {
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active ? colors.primary + '14' : 'transparent',
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '600',
                            color: active ? colors.primary : colors.text,
                          }}
                        >
                          {financingLabel(f, t.commercial)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
            <Pressable
              onPress={submitOffer}
              disabled={addOffer.isPending || !amount}
              style={[
                s.btn,
                {
                  backgroundColor: colors.primary,
                  marginTop: 14,
                  opacity: addOffer.isPending || !amount ? 0.55 : 1,
                },
              ]}
            >
              {addOffer.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: '#fff', fontWeight: '700' }}>Log {offerNoun}</Text>
              )}
            </Pressable>
          </View>
        )}

        {(offers ?? []).length === 0 && !adding ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13, fontStyle: 'italic' }}>
            {t.lease
              ? `No ${terms.offers} logged yet. When a ${t.commercial ? 'proposal' : 'rental application'} comes in, log it here to compare and respond.`
              : `No ${terms.offers} logged yet. When a buyer's agent sends ${t.commercial ? 'an LOI' : 'an offer'}, log it here to compare and respond.`}
          </Text>
        ) : (
          (offers ?? []).map((o: any) => {
            const tone = OFFER_TONE[o.status] || colors.textSecondary;
            return (
              <View
                key={o.id}
                style={[s.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
                    {offerAmount(o)}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={[s.statusChip, { borderColor: tone }]}>
                      <Text style={{ color: tone, fontSize: 10, fontWeight: '700' }}>
                        {offerStatusLabel(o.status).toUpperCase()}
                      </Text>
                    </View>
                    <Pressable onPress={() => removeOffer(o.id)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={16} color={colors.textSecondary} />
                    </Pressable>
                  </View>
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                  {o.buyer_name || terms.otherRole}
                  {o.buyer_agent ? ' · agent ' + o.buyer_agent : ''}
                  {t.lease && o.term_months ? ' · ' + formatTerm(o.term_months) : ''}
                  {!t.lease && o.financing ? ' · ' + financingLabel(o.financing, t.commercial) : ''}
                  {o.earnest_money != null ? (t.lease ? ' · Deposit ' : ' · EMD ') + money(o.earnest_money) : ''}
                </Text>

                {busyOffer === o.id ? (
                  <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} />
                ) : (
                  <View style={[s.chipRow, { marginTop: 10 }]}>
                    {OFFER_STATUSES.filter((st) => st.id !== o.status).map((st) => (
                      <Pressable
                        key={st.id}
                        onPress={() => setOfferStatus(o.id, st.id)}
                        style={[s.chip, { borderColor: colors.border }]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>
                          {st.id === 'accepted' ? 'Accept' : st.id === 'rejected' ? 'Reject' : st.id === 'countered' ? 'Counter' : st.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginBottom: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0,
    marginTop: 12,
    marginBottom: 4,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  statusChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  btn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
