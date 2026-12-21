import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable, Linking, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { formatPrice } from '@/lib/format';
import { Card, Pill } from '@/components/ui';
import {
  dealNumberRows,
  dealTerms,
  dealType,
  defaultRentBasis,
  formatRent,
  formatTerm,
  type DealFlavor,
} from '@/lib/dealKind';

/** "Mar 3, 2027" from a date-only string, without a timezone shift. */
function formatDay(iso: string): string {
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
  return Number.isNaN(d.getTime())
    ? String(iso)
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Read-only deal-info blocks shown to EVERY party on both the realtor and
 * client deal surfaces, so every number entered at any step is visible to
 * everyone: financials, logged offers, and signing links with designated
 * signers. Mirrors the web all-parties deal view.
 */

function money(v: any): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return formatPrice(n);
}

export function FinancialsCard({
  search,
  colors,
  flush = false,
  headerRight,
  sqft,
}: {
  search: any;
  colors: any;
  flush?: boolean;
  /** e.g. an Edit button on the realtor's screen. */
  headerRight?: React.ReactNode;
  /** The chosen property's size, for price per SF on commercial sales. */
  sqft?: number | null;
}) {
  // Same rows, labels, and math as the web Numbers card (lib/dealKind).
  const rows = dealNumberRows(search || {}, formatDay, { sqft: sqft ?? null });
  const lease = dealType(search).lease;

  if (rows.length === 0 && !search?.contract_url && !headerRight) return null;

  return (
    <Card title={lease ? 'Lease terms' : 'Numbers'} style={flush ? styles.flushCard : undefined} right={headerRight}>
      <View>
        {rows.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textSecondary }]}>
            {lease ? 'No lease terms entered yet.' : 'No financial terms entered yet.'}
          </Text>
        ) : (
          rows.map((r) => (
            <View key={r.key} style={styles.finRow}>
              <Text style={[styles.finLabel, { color: colors.textSecondary }]}>
                {r.label}
              </Text>
              <Text style={[styles.finValue, { color: colors.text }]}>
                {r.value}
              </Text>
            </View>
          ))
        )}
        {search?.contract_url ? (
          <Pressable
            onPress={() => Linking.openURL(search.contract_url)}
            style={{ paddingTop: 10 }}
          >
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 14, textDecorationLine: 'underline' }}>
              {lease ? 'View the lease' : 'View the contract'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

export function OffersCard({
  offers,
  colors,
  flush = false,
  flavor = null,
}: {
  offers: any[];
  colors: any;
  flush?: boolean;
  /** The deal: lease proposals show rent with its basis and the term. */
  flavor?: DealFlavor;
}) {
  if (!offers || offers.length === 0) return null;
  const lease = dealType(flavor).lease;
  const terms = dealTerms(flavor);
  return (
    <Card title={`${terms.Offers} received`} count={offers.length} style={flush ? styles.flushCard : undefined}>
      {offers.map((o, i) => (
        <View
          key={o.id}
          style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
        >
          <View style={styles.offerHead}>
            <Text style={[styles.offerAmount, { color: colors.text }]}>
              {(lease ? formatRent(o.amount, o.rate_basis || defaultRentBasis(flavor)) : money(o.amount)) || terms.Offer}
            </Text>
            <Pill
              label={String(o.status || 'received').replace(/_/g, ' ').replace(/^\w/, (c: string) => c.toUpperCase())}
              tone={o.status === 'accepted' ? 'green' : o.status === 'rejected' ? 'red' : o.status === 'countered' ? 'amber' : 'blue'}
            />
          </View>
          <Text style={[styles.offerMeta, { color: colors.textSecondary }]}>
            {[
              o.buyer_name,
              o.buyer_agent ? `agent ${o.buyer_agent}` : null,
              lease ? formatTerm(o.term_months) : o.financing,
              money(o.earnest_money) ? `${money(o.earnest_money)} ${lease ? 'deposit' : 'earnest'}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {o.offer_date ? (
            <Text style={[styles.offerMeta, { color: colors.textSecondary }]}>
              {new Date(o.offer_date).toLocaleDateString()}
            </Text>
          ) : null}
          {o.notes ? (
            <Text style={[styles.offerNotes, { color: colors.text }]}>{o.notes}</Text>
          ) : null}
        </View>
      ))}
    </Card>
  );
}

export function SigningLinksCard({
  envelopes,
  colors,
  flush = false,
  headerRight,
  emptyText,
}: {
  envelopes: any[];
  colors: any;
  flush?: boolean;
  headerRight?: React.ReactNode;
  /** Shown (instead of hiding the card) when there are no links yet. */
  emptyText?: string;
}) {
  if ((!envelopes || envelopes.length === 0) && !emptyText) return null;
  return (
    <Card title="Signatures" count={envelopes?.length || 0} style={flush ? styles.flushCard : undefined} right={headerRight}>
      {(!envelopes || envelopes.length === 0) && emptyText ? (
        <Text style={[styles.empty, { color: colors.textSecondary }]}>{emptyText}</Text>
      ) : null}
      {(envelopes || []).map((env, i) => {
        const rec: any = env.recipients;
        const label =
          (Array.isArray(rec) ? rec.find((r: any) => r?.label)?.label : rec?.label) ||
          'Document to sign';
        const signers: any[] = Array.isArray(rec)
          ? rec.filter((r: any) => r?.key || r?.name)
          : Array.isArray(rec?.signers)
            ? rec.signers
            : [];
        const signed = env.status === 'completed';
        const signedCount = signers.filter((s) => s.signed).length;
        return (
          <View
            key={env.id}
            style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
          >
            <View style={styles.offerHead}>
              <Text
                style={[styles.offerAmount, { color: colors.text, fontSize: 15, fontWeight: '600' }]}
                numberOfLines={1}
              >
                {label}
              </Text>
              <Pill label={signed ? 'Signed' : 'Awaiting signature'} tone={signed ? 'green' : 'amber'} />
            </View>
            {signers.length > 0 ? (
              <Text style={[styles.offerMeta, { color: colors.textSecondary }]}>
                {signedCount}/{signers.length} signed ·{' '}
                {signers
                  .map((s: any) => `${s.name}${s.signed ? ' ✓' : ''}`)
                  .join(', ')}
              </Text>
            ) : null}
            {env.envelope_url && !signed ? (
              <Pressable
                onPress={() => Linking.openURL(env.envelope_url)}
                style={{ paddingTop: 8 }}
              >
                <Text style={{ color: colors.text, fontWeight: '600', fontSize: 14, textDecorationLine: 'underline' }}>
                  Open to sign
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </Card>
  );
}

/**
 * Clickable tour-request cards. Tap to expand full detail. On the realtor
 * side, pass onConfirm/onDecline to act; the client side just sees the info.
 */
export function TourRequestsCard({
  tours,
  colors,
  onConfirm,
  onDecline,
  actingId,
  flush = false,
  allowReschedule = false,
}: {
  tours: any[];
  colors: any;
  onConfirm?: (id: string, when?: Date | null) => void;
  onDecline?: (id: string) => void;
  actingId?: string | null;
  flush?: boolean;
  allowReschedule?: boolean;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Record<string, Date>>({});
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const pending = (tours || []).filter(
    (t) => (t.status || 'pending') === 'pending'
  );
  const others = (tours || []).filter(
    (t) => (t.status || 'pending') !== 'pending'
  );
  if (!tours || tours.length === 0) return null;

  const renderTour = (t: any, isPending: boolean) => {
    const when = t.requested_at
      ? new Date(t.requested_at)
      : t.preferred_when
        ? new Date(t.preferred_when)
        : null;
    const whenLabel = when
      ? when.toLocaleString(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : t.preferred_when || 'Time TBD';
    const open = expanded === t.id;
    const acting = actingId === t.id;
    return (
      <Pressable
        key={t.id}
        onPress={() => setExpanded(open ? null : t.id)}
        style={[
          styles.tourItem,
          {
            backgroundColor: open ? colors.background : colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.tourHead}>
          <Ionicons
            name="calendar-outline"
            size={16}
            color={colors.primary}
          />
          <Text style={[styles.tourAddr, { color: colors.text }]} numberOfLines={1}>
            {t.house?.address || 'Tour request'}
          </Text>
          {isPending ? (
            <Pill label="Pending" tone="amber" />
          ) : (
            <Pill
              label={String(t.status).replace(/^\w/, (c: string) => c.toUpperCase())}
              tone={t.status === 'confirmed' ? 'green' : t.status === 'declined' || t.status === 'cancelled' ? 'red' : 'neutral'}
            />
          )}
        </View>
        <Text style={[styles.offerMeta, { color: colors.textSecondary }]}>
          {whenLabel}
        </Text>
        {open ? (
          <View style={{ marginTop: 6 }}>
            {t.notes ? (
              <Text style={[styles.offerNotes, { color: colors.text }]}>
                “{t.notes}”
              </Text>
            ) : (
              <Text style={[styles.offerMeta, { color: colors.textSecondary }]}>
                No notes from the client.
              </Text>
            )}
            {isPending && allowReschedule ? (
              <View style={{ marginTop: 8 }}>
                <Text style={[styles.offerMeta, { color: colors.textSecondary }]}>
                  Tour time:{' '}
                  <Text style={{ color: colors.text, fontWeight: '700' }}>
                    {(chosen[t.id] || when)
                      ? (chosen[t.id] || when)!.toLocaleString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })
                      : 'Set a time'}
                  </Text>
                </Text>
                <Pressable
                  onPress={() => setPickerFor(pickerFor === t.id ? null : t.id)}
                  style={{ paddingVertical: 6 }}
                >
                  <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 12 }}>
                    Change date / time
                  </Text>
                </Pressable>
                {pickerFor === t.id ? (
                  <DateTimePicker
                    mode="datetime"
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                    value={chosen[t.id] || when || new Date()}
                    onChange={(_e: any, d?: Date) => {
                      if (Platform.OS !== 'ios') setPickerFor(null);
                      if (d) setChosen((m) => ({ ...m, [t.id]: d }));
                    }}
                  />
                ) : null}
              </View>
            ) : null}
            {isPending && onConfirm && onDecline ? (
              <View style={styles.tourActions}>
                <Pressable
                  disabled={acting}
                  onPress={() => onDecline(t.id)}
                  style={[
                    styles.tourBtn,
                    { borderColor: colors.border, backgroundColor: colors.background },
                  ]}
                >
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                    Decline
                  </Text>
                </Pressable>
                <Pressable
                  disabled={acting}
                  onPress={() => onConfirm(t.id, chosen[t.id] || null)}
                  style={[
                    styles.tourBtn,
                    { backgroundColor: colors.primary, borderColor: colors.primary },
                  ]}
                >
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>
                    {acting ? 'Working…' : 'Confirm'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.tapHint, { color: colors.textSecondary }]}>
            Tap to {isPending ? 'view & respond' : 'view details'}
          </Text>
        )}
      </Pressable>
    );
  };

  return (
    <Card
      title="Tour requests"
      count={tours.length}
      description={pending.length ? `${pending.length} waiting for you` : undefined}
      style={flush ? styles.flushCard : undefined}
    >
      {pending.map((t) => renderTour(t, true))}
      {others.map((t) => renderTour(t, false))}
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 16, paddingTop: 16 },
  sectionFlush: { paddingHorizontal: 0 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0,
    marginBottom: 8,
  },
  card: { borderRadius: 14, borderWidth: 1, padding: 14 },
  flushCard: { marginHorizontal: 0 },
  item: { paddingVertical: 10 },
  tourItem: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 12, marginBottom: 8 },
  empty: { fontSize: 13 },
  finRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  finLabel: { fontSize: 14 },
  finValue: { fontSize: 14, fontWeight: '600' },
  offerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  offerAmount: { fontSize: 16, fontWeight: '700', flex: 1 },
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  offerMeta: { fontSize: 12, marginTop: 4 },
  offerNotes: { fontSize: 13, marginTop: 6, fontStyle: 'italic' },
  tourHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tourAddr: { fontSize: 15, fontWeight: '600', flex: 1 },
  tapHint: { fontSize: 11, marginTop: 6 },
  tourActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  tourBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
  },
});
