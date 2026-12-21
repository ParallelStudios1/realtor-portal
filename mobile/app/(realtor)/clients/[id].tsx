import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  SafeAreaView,
  Pressable,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import {
  useSearch,
  useHouses,
  useImportantDates,
  useDocuments,
  useActivities,
  useDealParticipants,
  useTourRequests,
  useListingOffers,
  useEsignEnvelopes,
} from '@/lib/queries';
import { useShowings } from '@/lib/dealActions';
import { useUpdateTourRequest } from '@/lib/mutations';
import { useToast } from '@/components/Toast';
import { humanError } from '@/lib/humanError';
import { apiFetch } from '@/lib/api';
import { openWebAuthed } from '@/lib/webBridge';
import { openDealDocument } from '@/lib/documents';
import { ActivityRow } from '@/components/ActivityRow';
import { Skeleton } from '@/components/Skeleton';
import { AgreedHomeCard } from '@/components/AgreedHomeCard';
import { FinancialsCard, OffersCard, SigningLinksCard, TourRequestsCard } from '@/components/DealInfo';
import { CalendarView, type CalEvent } from '@/components/CalendarView';
import { Card, Pill, Button, Row, PhaseTrack, Initials } from '@/components/ui';
import {
  DEAL_PHASES,
  dealTerms,
  dealType,
  propertyFacts,
  propertyTypeLabel,
  roleLabelFor,
  sideLabelFor,
} from '@/lib/dealKind';

/**
 * The realtor's deal screen. Every action lives on the card it changes —
 * "+ Add" on Homes adds a home, "Edit" on Numbers edits the numbers — so
 * there is no separate grid of buttons repeating what the cards offer.
 */
export default function RealtorDealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userProfile } = useAuth();
  const { colors } = useTheme();
  const toast = useToast();

  const { data: search, isLoading, refetch: refetchSearch } = useSearch(id);
  const { data: houses, refetch: refetchHouses } = useHouses(id);
  const { data: dates, refetch: refetchDates } = useImportantDates(id);
  const { data: documents, refetch: refetchDocs } = useDocuments(id);
  const { data: activities, refetch: refetchActivities } = useActivities(id);
  const { data: participants, refetch: refetchParticipants } = useDealParticipants(id);
  const { data: tours, refetch: refetchTours } = useTourRequests(id);
  const { data: offers, refetch: refetchOffers } = useListingOffers(id);
  const { data: envelopes, refetch: refetchEnvelopes } = useEsignEnvelopes(id);
  const { data: showings, refetch: refetchShowings } = useShowings(id);

  const updateTour = useUpdateTourRequest();
  const [actingTour, setActingTour] = React.useState<string | null>(null);
  const [dateBusy, setDateBusy] = React.useState<string | null>(null);
  const [openingDoc, setOpeningDoc] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const go = (path: string) => router.push(`/(realtor)/clients/${id}/${path}` as any);

  const handleTour = async (tourRequestId: string, status: 'confirmed' | 'declined', confirmedWhen?: Date | null) => {
    setActingTour(tourRequestId);
    try {
      await updateTour.mutateAsync({ tourRequestId, status, confirmedWhen });
      await refetchTours();
      toast.show(status === 'confirmed' ? 'Tour confirmed.' : 'Tour declined.', { variant: 'success' });
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setActingTour(null);
    }
  };

  const toggleDateDone = async (dateId: string, currentlyDone: boolean) => {
    setDateBusy(dateId);
    try {
      await apiFetch('/api/dates/complete', { method: 'POST', body: { date_id: dateId, done: !currentlyDone } });
      await refetchDates();
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setDateBusy(null);
    }
  };

  const openDoc = async (doc: any) => {
    setOpeningDoc(doc.id);
    try {
      await openDealDocument({ id: doc.id, storage_path: doc.storage_path });
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setOpeningDoc(null);
    }
  };

  const calEvents = React.useMemo<CalEvent[]>(() => {
    const out: CalEvent[] = [];
    for (const d of (dates ?? []) as any[]) {
      if (d.date) out.push({ dateStr: String(d.date).slice(0, 10), label: d.label || 'Important date', kind: 'date', time: d.event_time || null });
    }
    for (const t of (tours ?? []) as any[]) {
      const w = t.requested_at || t.preferred_when;
      if (!w) continue;
      const dt = new Date(w);
      if (isNaN(dt.getTime())) continue;
      out.push({
        dateStr: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
        label: `Tour: ${t.house?.address || dealTerms(search as any).property}`,
        kind: 'tour',
        time: dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
      });
    }
    return out;
  }, [dates, tours]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refetchSearch(), refetchHouses(), refetchDates(), refetchDocs(), refetchActivities(),
        refetchParticipants(), refetchTours(), refetchOffers(), refetchEnvelopes(), refetchShowings(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  // Less-used actions live behind the "…" button in the header.
  const openMore = () => {
    Alert.alert('More', undefined, [
      { text: 'Send an urgent alert', onPress: () => go('alert') },
      { text: 'Deal type', onPress: () => go('deal-type') },
      {
        text: dealType(search as any).lease ? 'Lease dates & details' : 'Contract dates & details',
        onPress: () => go('under-contract'),
      },
      { text: 'Attorney details', onPress: () => go('attorney') },
      { text: 'Open on the web', onPress: () => openWebAuthed(`/dashboard/deals/${(search as any)?.id || id}`) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  if (isLoading || !search) {
    return (
      <SafeAreaView style={[s.container, { backgroundColor: colors.background }]}>
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <Skeleton width={'60%'} height={22} style={{ marginTop: 8 }} />
          <Skeleton width={'40%'} height={14} style={{ marginTop: 8 }} />
          {Array.from({ length: 4 }).map((_, i) => (
            <View key={i} style={[s.skelCard, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Skeleton width={120} height={12} />
              <Skeleton width={'90%'} height={14} style={{ marginTop: 10 }} />
              <Skeleton width={'70%'} height={14} style={{ marginTop: 6 }} />
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const deal: any = search;
  const isSeller = deal.kind === 'seller';
  const t = dealType(deal);
  const terms = dealTerms(deal);
  // "Client" on a purchase (as always), otherwise their side of the table.
  const principalRole = isSeller || t.lease ? terms.clientRole : 'Client';
  const agreedHouse = ((houses ?? []) as any[]).find((h) => h.id === deal.offer_house_id) || null;
  const isGuest = !!userProfile?.firm_id && deal.firm_id && deal.firm_id !== userProfile.firm_id;
  const phaseIdx = (DEAL_PHASES as readonly string[]).indexOf(deal.phase || 'searching');
  const beforeContract = phaseIdx >= 0 && phaseIdx < (DEAL_PHASES as readonly string[]).indexOf('under_contract');
  const title = deal.client?.full_name || deal.name || terms.typeLabel;
  const now = Date.now();
  const upcomingShowings = ((showings ?? []) as any[]).filter(
    (sh) => sh.status !== 'canceled' && sh.status !== 'completed' && new Date(sh.scheduled_at).getTime() >= now - 3600e3
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.background }]}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        {/* Header */}
        <View style={s.header}>
          <Initials name={title} size={44} color={colors.primary} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[s.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
            <Text style={[s.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              {[terms.typeLabel, deal.property_type ? propertyTypeLabel(deal.property_type) : null,
                deal.client?.full_name && deal.name ? deal.name : null,
                'Started ' + new Date(deal.started_at || deal.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })]
                .filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Pressable onPress={openMore} hitSlop={10} style={[s.moreBtn, { borderColor: colors.border, backgroundColor: colors.surface }]} accessibilityLabel="More actions">
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.text} />
          </Pressable>
        </View>

        {isGuest ? (
          <View style={[s.notice, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>You&apos;re a guest on this deal. </Text>
              Another firm runs it, so it&apos;s covered by their plan.
            </Text>
          </View>
        ) : null}

        {/* Phase */}
        <Card>
          <View style={{ paddingTop: 14 }}>
            <PhaseTrack phase={deal.phase} flavor={deal} accent={colors.primary} />
            {deal.subphase ? (
              <Text style={[s.subphase, { color: colors.textSecondary }]}>
                Status: <Text style={{ color: colors.text, fontWeight: '500' }}>{deal.subphase}</Text>
              </Text>
            ) : null}
            <View style={s.btnRow}>
              <Button label="Change phase" variant="secondary" size="sm" onPress={() => go('phase')} />
              {beforeContract ? <Button label={terms.contractAction} size="sm" onPress={() => go('under-contract')} /> : null}
            </View>
          </View>
        </Card>

        {deal.offer_house_id && deal.house_agreed_at ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            <AgreedHomeCard search={search} onPress={() => go(`houses/${deal.offer_house_id}`)} />
          </View>
        ) : null}

        {/* Homes / listing */}
        <Card title={isSeller ? 'Listing' : terms.Properties} count={(houses ?? []).length} actionLabel="+ Add" onAction={() => go('add-house')} flush>
          {(houses ?? []).length === 0 ? (
            <Text style={[s.empty, { color: colors.textSecondary }]}>
              {isSeller
                ? `Add the ${terms.property} you are ${t.lease ? 'leasing' : 'selling'}.`
                : `Add the ${terms.properties} your client is considering.`}
            </Text>
          ) : (
            <View style={s.listPad}>
              {(houses ?? []).map((h: any, i: number) => (
                <Row
                  key={h.id}
                  icon={t.commercial ? 'business-outline' : 'home-outline'}
                  title={h.address}
                  subtitle={[
                    ...((t.lease ? h.lease_rate != null : h.list_price != null) ? [] : [t.lease ? 'No rent yet' : 'No price yet']),
                    ...propertyFacts(h, deal).slice(0, 4),
                    h.mls_number ? `FMLS# ${h.mls_number}` : null,
                    deal.offer_house_id === h.id ? terms.agreedLabel : null,
                  ].filter(Boolean).join(' · ')}
                  onPress={() => go(`houses/${h.id}`)}
                  last={i === (houses ?? []).length - 1 && !isSeller}
                />
              ))}
              {isSeller ? (
                <Row
                  icon="pricetag-outline"
                  title={`Listing & ${terms.offers}`}
                  subtitle={`Status, ${t.lease ? 'asking rent' : 'price'}, MLS and ${terms.offers} received`}
                  onPress={() => go('listing')}
                  last
                />
              ) : null}
            </View>
          )}
        </Card>

        {/* Showings */}
        <Card title="Showings" count={upcomingShowings.length} actionLabel="+ Schedule" onAction={() => go('showings')} flush>
          {upcomingShowings.length === 0 ? (
            <Text style={[s.empty, { color: colors.textSecondary }]}>No upcoming showings.</Text>
          ) : (
            <View style={s.listPad}>
              {upcomingShowings.slice(0, 4).map((sh: any, i: number, arr: any[]) => (
                <Row
                  key={sh.id}
                  icon="walk-outline"
                  title={sh.house?.address || sh.location || 'Showing'}
                  subtitle={new Date(sh.scheduled_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ` · ${sh.duration_minutes || 30} min`}
                  trailing={<Pill label={String(sh.status || 'scheduled').replace(/^\w/, (c: string) => c.toUpperCase())} tone={sh.status === 'confirmed' ? 'green' : 'amber'} />}
                  onPress={() => go('showings')}
                  last={i === arr.length - 1}
                />
              ))}
            </View>
          )}
        </Card>

        <TourRequestsCard
          tours={tours ?? []}
          colors={colors}
          actingId={actingTour}
          allowReschedule
          onConfirm={(tid, when) => handleTour(tid, 'confirmed', when)}
          onDecline={(tid) => handleTour(tid, 'declined')}
        />

        {/* Documents — tap to open */}
        <Card title="Documents" count={(documents ?? []).length} actionLabel="+ Upload" onAction={() => go('upload')} flush>
          {(documents ?? []).length === 0 ? (
            <Text style={[s.empty, { color: colors.textSecondary }]}>
              {t.lease
                ? 'Leases, applications, and anything else you share show up here.'
                : t.commercial
                  ? 'Contracts, due diligence reports, and anything else you share show up here.'
                  : 'Contracts, disclosures and anything else you share shows up here.'}
            </Text>
          ) : (
            <View style={s.listPad}>
              {(documents ?? []).map((d: any, i: number) => (
                <Row
                  key={d.id}
                  icon="document-text-outline"
                  title={d.name}
                  subtitle={[d.folder || 'General', new Date(d.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
                    d.visibility === 'firm' ? 'Your team only' : d.visibility === 'restricted' ? 'Specific people' : null].filter(Boolean).join(' · ')}
                  trailing={openingDoc === d.id ? <ActivityIndicator size="small" color={colors.textSecondary} /> : <Ionicons name="open-outline" size={16} color="#94A3B8" />}
                  onPress={() => openDoc(d)}
                  last={i === (documents ?? []).length - 1}
                />
              ))}
            </View>
          )}
        </Card>

        <SigningLinksCard
          envelopes={envelopes ?? []}
          colors={colors}
          emptyText="Paste a DocuSign (or any e-sign) link so everyone can sign from the deal."
          headerRight={<Button label="+ Add" variant="secondary" size="sm" onPress={() => go('docusign')} />}
        />

        {/* Conversations */}
        <Card title="Messages" flush>
          <View style={s.listPad}>
            <Row icon="chatbubbles-outline" title="Deal chat" subtitle="Everyone on this deal sees it" onPress={() => go('deal-chat')} />
            <Row icon="lock-closed-outline" title="Private messages" subtitle="One-on-one with someone on the deal" onPress={() => go('participants')} last />
          </View>
        </Card>

        <FinancialsCard
          search={search}
          colors={colors}
          sqft={agreedHouse?.square_feet ?? null}
          headerRight={<Button label="Edit" variant="secondary" size="sm" onPress={() => go('financials')} />}
        />

        <OffersCard offers={offers ?? []} colors={colors} flavor={deal} />

        {/* Key dates — calendar + list; tap the circle to mark done */}
        <Card title="Key dates" count={(dates ?? []).length} actionLabel="+ Add" onAction={() => go('add-date')}>
          <CalendarView events={calEvents} colors={colors} bare />
          {(dates ?? []).length > 0 ? (
            <View style={[s.dateList, { borderTopColor: colors.border }]}>
              {(dates ?? []).map((d: any, i: number) => {
                const done = !!d.completed_at;
                const overdue = !done && d.date && String(d.date).slice(0, 10) < today;
                return (
                  <Pressable
                    key={d.id}
                    onPress={() => toggleDateDone(d.id, done)}
                    disabled={dateBusy === d.id}
                    style={[s.dateRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
                  >
                    <Ionicons
                      name={done ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={done ? colors.success : '#94A3B8'}
                      style={{ marginRight: 10 }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[s.dateLabel, { color: done ? colors.textSecondary : colors.text, textDecorationLine: done ? 'line-through' : 'none' }]}>
                        {d.label}
                      </Text>
                      {overdue ? <Text style={[s.dateHint, { color: colors.error }]}>Past due — tap to mark done</Text> : null}
                      {done && d.auto_completed ? <Text style={[s.dateHint, { color: colors.textSecondary }]}>Marked done automatically</Text> : null}
                    </View>
                    <Text style={[s.dateValue, { color: overdue ? colors.error : colors.textSecondary }]}>
                      {new Date(String(d.date).slice(0, 10) + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      {d.event_time ? '\n' + String(d.event_time).slice(0, 5) : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </Card>

        {/* People */}
        <Card
          title="People"
          count={(participants ?? []).length + (deal.client_id ? 1 : 0)}
          right={
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Button label="Manage" variant="ghost" size="sm" onPress={() => go('participants')} />
              <Button label="+ Add" variant="secondary" size="sm" onPress={() => go('add-party')} />
            </View>
          }
          flush
        >
          <View style={s.listPad}>
            {deal.client?.full_name || deal.client?.email ? (
              <Row icon="person-outline" title={deal.client.full_name || deal.client.email} subtitle={principalRole} />
            ) : null}
            {deal.attorney_name ? (
              <Row icon="briefcase-outline" title={deal.attorney_name} subtitle={['Attorney', deal.attorney_email].filter(Boolean).join(' · ')} onPress={() => go('attorney')} />
            ) : null}
            {(participants ?? []).map((p: any, i: number) => (
              <Row
                key={p.id}
                icon="people-outline"
                title={p.external_name || p.external_email || p.external_phone || 'Unnamed'}
                subtitle={[
                  roleLabelFor(p.role || 'other', deal),
                  p.role === 'co_realtor' && p.represents ? sideLabelFor(p.represents, deal) : null,
                  p.external_email,
                  p.external_phone,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                last={i === (participants ?? []).length - 1}
              />
            ))}
            {(participants ?? []).length === 0 && !deal.client_id && !deal.attorney_name ? (
              <Text style={[s.empty, { color: colors.textSecondary, paddingHorizontal: 0 }]}>
                Add the client, co-realtor, attorney, {t.lease ? 'property manager' : 'lender'} — anyone working on this deal.
              </Text>
            ) : null}
          </View>
        </Card>

        <Card title="Activity" count={(activities ?? []).length || null}>
          {(activities ?? []).length === 0 ? (
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>What happens on this deal shows up here.</Text>
          ) : (
            (activities ?? []).slice(0, 10).map((a: any, i: number, arr: any[]) => (
              <ActivityRow key={a.id} activity={a} kind={deal} last={i === arr.length - 1} />
            ))
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  title: { fontSize: 22, fontWeight: '600', letterSpacing: -0.3 },
  subtitle: { fontSize: 13, marginTop: 2 },
  moreBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  notice: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  subphase: { fontSize: 14, marginTop: 12 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  empty: { fontSize: 14, paddingHorizontal: 16, paddingBottom: 16 },
  listPad: { paddingHorizontal: 16, paddingBottom: 4 },
  dateList: { marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  dateRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  dateLabel: { fontSize: 15, fontWeight: '500' },
  dateHint: { fontSize: 12, marginTop: 2 },
  dateValue: { fontSize: 13, textAlign: 'right' },
  skelCard: { marginTop: 16, padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
});
