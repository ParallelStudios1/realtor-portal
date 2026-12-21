import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  SafeAreaView,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { supabase } from '@/lib/supabase';
import { useQueryClient } from '@tanstack/react-query';
import { useSearch, useHouses } from '@/lib/queries';
import { useToast } from '@/components/Toast';
import { humanError } from '@/lib/humanError';
import {
  RENT_BASES,
  dealTerms,
  dealType,
  defaultRentBasis,
  formatRent,
  phaseLabelFor,
  propertyFacts,
} from '@/lib/dealKind';

/**
 * Realtor phase-change screen - parity with the web phase-update flow.
 *
 * Staff picks a target phase and, for offer_made / counter_offer / closing /
 * closed, the screen reveals + requires the right fields. On submit we POST to
 * the deployed /api/deals/{searchId}/phase endpoint (Bearer auth, JSON).
 *
 * Validation failures come back HTTP 200 with { ok:false, error } - we check
 * `ok` and surface `error` via a toast. `under_contract` is intentionally
 * absent from the picker here; it uses the dedicated Under contract screen.
 *
 * Required fields enforced both client-side (button gating + inline hints) and
 * server-side (lib/phaseRules on the web):
 *   Sales                               Leases
 *   - offer_made   → amount + house     proposed rent + property
 *   - counter_offer→ counter amount     counter rent
 *   - closing      → date + amount      lease signing date + agreed rent
 *   - closed       → final amount       agreed rent (falls back to the deal's)
 */

type Phase = 'searching' | 'awaiting_offer' | 'offer_made' | 'counter_offer' | 'closing' | 'closed';

const PHASE_IDS: Phase[] = ['searching', 'awaiting_offer', 'offer_made', 'counter_offer', 'closing', 'closed'];

/** What moving to each phase asks for, worded for the kind of deal. */
function phaseHint(id: Phase, flavor: any): string {
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  if (t.lease) {
    switch (id) {
      case 'searching':
        return 'Back to actively looking.';
      case 'awaiting_offer':
        return `${terms.Property} chosen - preparing the ${terms.offer}.`;
      case 'offer_made':
        return `Needs the proposed rent + which ${terms.property} it's for.`;
      case 'counter_offer':
        return 'Needs the counter rent.';
      case 'closing':
        return 'Needs the lease signing date + the agreed rent.';
      case 'closed':
        return 'Needs the agreed rent.';
    }
  }
  switch (id) {
    case 'searching':
      return 'Back to actively looking.';
    case 'awaiting_offer':
      return `${terms.Property} agreed - preparing the ${terms.offer}.`;
    case 'offer_made':
      return `Needs ${t.commercial ? 'the LOI price' : 'an offer amount'} + which ${terms.property} it's on.`;
    case 'counter_offer':
      return 'Needs the counter-offer amount.';
    case 'closing':
      return 'Needs a closing date + closing amount.';
    case 'closed':
      return 'Needs the final closing amount.';
  }
}

/** A picked date as YYYY-MM-DD in the phone's own time zone. */
function ymd(d: Date): string {
  const pad = (n: number) => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function apiBaseUrl() {
  return (
    (process.env.EXPO_PUBLIC_API_URL as string | undefined) ||
    'https://realtorportal.parallelstudios.co'
  ).replace(/\/$/, '');
}

function parseMoney(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export default function PhaseScreen() {
  const { id: searchId } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: search } = useSearch(searchId);
  const { data: houses, isLoading: housesLoading } = useHouses(searchId);
  const houseList = useMemo(() => (houses ?? []) as any[], [houses]);

  const [phase, setPhase] = useState<Phase | null>(null);
  const [offerAmount, setOfferAmount] = useState('');
  const [offerHouseId, setOfferHouseId] = useState<string | null>(null);
  const [counterAmount, setCounterAmount] = useState('');
  const [closingAmount, setClosingAmount] = useState('');
  const [closedMessage, setClosedMessage] = useState('');
  const [closingDate, setClosingDate] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Leases: rent basis, agreed rent, and the commencement / move-in date.
  const flavor: any = search ?? null;
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const [basis, setBasis] = useState<string>('month');
  const [rent, setRent] = useState('');
  const [leaseStart, setLeaseStart] = useState<Date | null>(null);
  const [showStartPicker, setShowStartPicker] = useState(false);
  React.useEffect(() => {
    if (!search) return;
    setBasis((search as any).lease_rate_basis || defaultRentBasis(search as any));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(search as any)?.id]);

  // Never re-ask a number the deal already knows: an offer starts from the
  // chosen house's list price; the closing amount starts from the latest
  // agreed number on the deal. Only fills EMPTY fields.
  React.useEffect(() => {
    if (phase !== 'offer_made' || offerAmount) return;
    const h = houseList.find((x) => x.id === offerHouseId) ?? (houseList.length === 1 ? houseList[0] : null);
    if (t.lease) {
      if (h?.lease_rate != null) {
        setOfferAmount(String(h.lease_rate));
        if (h.lease_rate_basis) setBasis(h.lease_rate_basis);
      }
    } else if (h?.list_price != null) setOfferAmount(String(h.list_price));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, offerHouseId, houseList.length]);
  React.useEffect(() => {
    if (phase !== 'closing' && phase !== 'closed') return;
    const s: any = search;
    if (t.lease) {
      if (rent) return;
      const known = s?.lease_rate ?? s?.counter_offer_amount ?? s?.offer_amount;
      if (known != null && Number(known) > 0) setRent(String(known));
      return;
    }
    if (closingAmount) return;
    const known = s?.counter_offer_amount ?? s?.offer_amount ?? s?.closing_amount;
    if (known != null && Number(known) > 0) setClosingAmount(String(known));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Client-side gate mirroring the server's per-phase requirements.
  const canSubmit = useMemo(() => {
    if (!searchId || !phase || submitting) return false;
    if (phase === 'offer_made') {
      return !!parseMoney(offerAmount) && !!offerHouseId;
    }
    if (phase === 'counter_offer') {
      return !!parseMoney(counterAmount);
    }
    if (phase === 'closing') {
      return t.lease
        ? !!closingDate && (!!parseMoney(rent) || Number((search as any)?.lease_rate) > 0)
        : !!closingDate && !!parseMoney(closingAmount);
    }
    if (phase === 'closed') {
      // The amount falls back server-side to the one already on the deal.
      return t.lease
        ? !!parseMoney(rent) || Number((search as any)?.lease_rate) > 0
        : !!parseMoney(closingAmount) || !!(search as any)?.closing_amount;
    }
    return true; // searching
  }, [
    searchId,
    phase,
    submitting,
    offerAmount,
    offerHouseId,
    counterAmount,
    closingDate,
    closingAmount,
    rent,
    search,
    t.lease,
  ]);

  const submit = async () => {
    if (!searchId || !phase) {
      toast.show('Pick a target phase first.', { variant: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;

      const body: Record<string, any> = { phase };
      if (t.lease) body.lease_rate_basis = basis;
      if (phase === 'offer_made') {
        body.offer_amount = parseMoney(offerAmount);
        body.offer_house_id = offerHouseId;
      }
      if (phase === 'counter_offer') {
        body.counter_offer_amount = parseMoney(counterAmount);
      }
      if (phase === 'closing') {
        body.closing_date = closingDate ? ymd(closingDate) : undefined;
        if (t.lease) {
          const r = parseMoney(rent);
          if (r != null) body.lease_rate = r;
          if (leaseStart) body.lease_start = ymd(leaseStart);
        } else {
          body.closing_amount = parseMoney(closingAmount);
        }
      }
      if (phase === 'closed') {
        if (t.lease) {
          const r = parseMoney(rent);
          if (r != null) body.lease_rate = r;
        } else {
          const amt = parseMoney(closingAmount);
          if (amt != null) body.closing_amount = amt;
        }
        if (closedMessage.trim()) body.closed_message = closedMessage.trim();
      }

      const r = await fetch(`${apiBaseUrl()}/api/deals/${searchId}/phase`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      const raw = await r.text();
      let json: any = null;
      try {
        json = raw ? JSON.parse(raw) : null;
      } catch {}
      // Validation failures come back HTTP 200 with ok:false - check ok.
      if (!r.ok || !json?.ok) {
        throw new Error(json?.error || `Failed (HTTP ${r.status}).`);
      }

      // Refresh everything the deal + client home screens read.
      queryClient.invalidateQueries({ queryKey: ['search', searchId] });
      queryClient.invalidateQueries({ queryKey: ['clientSearches'] });
      queryClient.invalidateQueries({ queryKey: ['realtorDeals'] });
      queryClient.invalidateQueries({ queryKey: ['activities', searchId] });
      queryClient.invalidateQueries({ queryKey: ['houses', searchId] });
      queryClient.invalidateQueries({ queryKey: ['importantDates', searchId] });

      toast.show('Deal phase updated.', { variant: 'success' });
      router.back();
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          Update phase
        </Text>
        <View style={{ width: 28 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.intro, { color: colors.textSecondary }]}>
            Move this deal to a new phase. The client gets a message on
            milestones. To move to {phaseLabelFor('under_contract', flavor)}, use
            &ldquo;{terms.contractAction}&rdquo; on the deal.
          </Text>

          <Text style={[styles.label, { color: colors.textSecondary }]}>
            New phase
          </Text>
          <View style={styles.pillGrid}>
            {PHASE_IDS.map((pid) => {
              const p = { id: pid };
              const selected = phase === p.id;
              const current = (search as any)?.phase === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setPhase(p.id)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: selected
                        ? colors.primary
                        : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: selected ? '#fff' : colors.text,
                      fontWeight: '600',
                      fontSize: 13,
                    }}
                  >
                    {phaseLabelFor(p.id, flavor)}
                    {current ? ' (now)' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {phase && (
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              {phaseHint(phase, flavor)}
            </Text>
          )}

          {/* offer_made → amount + house */}
          {phase === 'offer_made' && (
            <>
              <Text
                style={[styles.label, { color: colors.textSecondary, marginTop: 24 }]}
              >
                {t.lease ? 'Proposed rent' : t.commercial ? 'LOI price' : 'Offer amount'}
              </Text>
              <TextInput
                value={offerAmount}
                onChangeText={setOfferAmount}
                placeholder={t.lease ? (t.commercial ? '$28.50' : '$2,400') : '$450,000'}
                placeholderTextColor={colors.textSecondary}
                keyboardType={t.lease ? 'decimal-pad' : 'numeric'}
                style={[
                  styles.input,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                  },
                ]}
              />

              {t.lease ? <BasisChips value={basis} onChange={setBasis} colors={colors} /> : null}

              <Text
                style={[styles.label, { color: colors.textSecondary, marginTop: 16 }]}
              >
                {terms.Property} the {terms.offer} is for
              </Text>
              {housesLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} />
              ) : houseList.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textSecondary }]}>
                  No {terms.properties} on this deal yet. Add a {terms.property} first.
                </Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {houseList.map((h) => {
                    const selected = offerHouseId === h.id;
                    return (
                      <Pressable
                        key={h.id}
                        onPress={() => setOfferHouseId(h.id)}
                        style={[
                          styles.houseRow,
                          {
                            borderColor: selected
                              ? colors.primary
                              : colors.border,
                            backgroundColor: selected
                              ? colors.primary + '14'
                              : colors.surface,
                          },
                        ]}
                      >
                        <Ionicons
                          name={
                            selected ? 'radio-button-on' : 'radio-button-off'
                          }
                          size={20}
                          color={selected ? colors.primary : colors.textSecondary}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={[styles.houseAddr, { color: colors.text }]}
                            numberOfLines={1}
                          >
                            {h.address}
                          </Text>
                          <Text
                            style={[
                              styles.housePrice,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {propertyFacts(h, flavor)[0] || (t.lease ? 'No rent yet' : 'No price')}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </>
          )}

          {/* counter_offer → counter amount */}
          {phase === 'counter_offer' && (
            <>
              <Text
                style={[styles.label, { color: colors.textSecondary, marginTop: 24 }]}
              >
                {t.lease ? 'Counter rent' : 'Counter-offer amount'}
              </Text>
              <TextInput
                value={counterAmount}
                onChangeText={setCounterAmount}
                placeholder={t.lease ? (t.commercial ? '$29.00' : '$2,450') : '$465,000'}
                placeholderTextColor={colors.textSecondary}
                keyboardType={t.lease ? 'decimal-pad' : 'numeric'}
                style={[
                  styles.input,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                  },
                ]}
              />
            </>
          )}

          {/* closing → date + amount */}
          {phase === 'closing' && (
            <>
              <Text
                style={[styles.label, { color: colors.textSecondary, marginTop: 24 }]}
              >
                {t.lease ? 'Lease signing date' : 'Closing date'}
              </Text>
              <Pressable
                onPress={() => setShowDatePicker(true)}
                style={[
                  styles.input,
                  { borderColor: colors.border, backgroundColor: colors.surface },
                ]}
              >
                <Text
                  style={{
                    color: closingDate ? colors.text : colors.textSecondary,
                    fontSize: 16,
                  }}
                >
                  {closingDate
                    ? closingDate.toLocaleDateString()
                    : 'Pick a date'}
                </Text>
              </Pressable>
              {showDatePicker && (
                <DateTimePicker
                  value={closingDate || new Date()}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'inline' : 'default'}
                  onChange={(e: DateTimePickerEvent, d?: Date) => {
                    if (Platform.OS !== 'ios') setShowDatePicker(false);
                    if (e.type === 'set' && d) setClosingDate(d);
                  }}
                />
              )}

              {t.lease ? (
                <>
                  <Text
                    style={[styles.label, { color: colors.textSecondary, marginTop: 16 }]}
                  >
                    Agreed rent
                  </Text>
                  <TextInput
                    value={rent}
                    onChangeText={setRent}
                    placeholder={t.commercial ? '$28.50' : '$2,400'}
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    style={[
                      styles.input,
                      {
                        color: colors.text,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  />
                  <BasisChips value={basis} onChange={setBasis} colors={colors} />
                  <Text
                    style={[styles.label, { color: colors.textSecondary, marginTop: 16 }]}
                  >
                    {t.commercial ? 'Commencement' : 'Move-in'} (optional)
                  </Text>
                  <Pressable
                    onPress={() => setShowStartPicker(true)}
                    style={[styles.input, { borderColor: colors.border, backgroundColor: colors.surface }]}
                  >
                    <Text style={{ color: leaseStart ? colors.text : colors.textSecondary, fontSize: 16 }}>
                      {leaseStart ? leaseStart.toLocaleDateString() : 'Pick a date'}
                    </Text>
                  </Pressable>
                  {showStartPicker && (
                    <DateTimePicker
                      value={leaseStart || new Date()}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'inline' : 'default'}
                      onChange={(e: DateTimePickerEvent, d?: Date) => {
                        if (Platform.OS !== 'ios') setShowStartPicker(false);
                        if (e.type === 'set' && d) setLeaseStart(d);
                      }}
                    />
                  )}
                </>
              ) : (
                <>
                  <Text
                    style={[styles.label, { color: colors.textSecondary, marginTop: 16 }]}
                  >
                    Closing amount
                  </Text>
                  <TextInput
                    value={closingAmount}
                    onChangeText={setClosingAmount}
                    placeholder="$460,000"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    style={[
                      styles.input,
                      {
                        color: colors.text,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  />
                </>
              )}
            </>
          )}

          {/* closed → final amount + optional message */}
          {phase === 'closed' && (
            <>
              <Text
                style={[styles.label, { color: colors.textSecondary, marginTop: 24 }]}
              >
                {t.lease ? 'Agreed rent' : 'Final closing amount'}
              </Text>
              {t.lease ? (
                <>
                  <TextInput
                    value={rent}
                    onChangeText={setRent}
                    placeholder={
                      (search as any)?.lease_rate
                        ? formatRent((search as any).lease_rate, basis) || ''
                        : t.commercial
                          ? '$28.50'
                          : '$2,400'
                    }
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    style={[
                      styles.input,
                      {
                        color: colors.text,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  />
                  <BasisChips value={basis} onChange={setBasis} colors={colors} />
                  {(search as any)?.lease_rate ? (
                    <Text style={[styles.hint, { color: colors.textSecondary }]}>
                      Leave blank to keep the rent already on the deal (
                      {formatRent((search as any).lease_rate, basis)}).
                    </Text>
                  ) : null}
                </>
              ) : (
                <>
                  <TextInput
                    value={closingAmount}
                    onChangeText={setClosingAmount}
                    placeholder={
                      (search as any)?.closing_amount
                        ? '$' + Number((search as any).closing_amount).toLocaleString()
                        : '$460,000'
                    }
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    style={[
                      styles.input,
                      {
                        color: colors.text,
                        borderColor: colors.border,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  />
                  {(search as any)?.closing_amount ? (
                    <Text style={[styles.hint, { color: colors.textSecondary }]}>
                      Leave blank to keep the existing amount ($
                      {Number((search as any).closing_amount).toLocaleString()}).
                    </Text>
                  ) : null}
                </>
              )}

              <Text
                style={[styles.label, { color: colors.textSecondary, marginTop: 16 }]}
              >
                Congrats message (optional)
              </Text>
              <TextInput
                value={closedMessage}
                onChangeText={setClosedMessage}
                placeholder="A note your client sees on their home screen"
                placeholderTextColor={colors.textSecondary}
                multiline
                style={[
                  styles.input,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    minHeight: 80,
                  },
                ]}
              />
            </>
          )}

          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            style={[
              styles.submit,
              { backgroundColor: canSubmit ? colors.primary : colors.border },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitLabel}>Update phase</Text>
            )}
          </Pressable>
          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** How the rent is quoted: per month, per year, per SF per year, per SF per month. */
function BasisChips({
  value,
  onChange,
  colors,
}: {
  value: string;
  onChange: (v: string) => void;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  return (
    <View style={[styles.pillGrid, { marginTop: 10 }]}>
      {RENT_BASES.map((b) => {
        const on = b.id === value;
        return (
          <Pressable
            key={b.id}
            onPress={() => onChange(b.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              styles.pill,
              { backgroundColor: on ? colors.primary : colors.surface, borderColor: on ? colors.primary : colors.border },
            ]}
          >
            <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '600', fontSize: 13 }}>{b.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  container: { padding: 16 },
  intro: { fontSize: 13, lineHeight: 18, marginBottom: 20 },
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0,
    marginBottom: 8,
  },
  hint: { fontSize: 12, marginTop: 8 },
  empty: { fontSize: 13, fontStyle: 'italic', paddingVertical: 12 },
  pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  houseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  houseAddr: { fontSize: 14, fontWeight: '600' },
  housePrice: { fontSize: 12, marginTop: 2 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  submit: {
    marginTop: 28,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  submitLabel: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
