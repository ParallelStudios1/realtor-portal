import React, { useEffect, useState } from 'react';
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
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { supabase } from '@/lib/supabase';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/Toast';
import { humanError } from '@/lib/humanError';
import { defaultPartyPermissions } from '@/lib/partyPermissions';
import { useSearch, useHouses } from '@/lib/queries';
import { dealTerms, dealType, type DealFlavor } from '@/lib/dealKind';

/**
 * Mobile "Add party to deal" screen. Mirrors the web AddPartyModal:
 *
 *   - Email required (it's how every party gets access + notices - the API
 *     rejects a party without one), phone optional for a text invite
 *   - Role picker covering every PartyRole the web supports, worded for the
 *     deal (tenant / landlord on a lease)
 *   - Which side a co-realtor represents, and an optional single property
 *     to scope them to
 *   - Visibility checkboxes
 *
 * Posts to /api/participants/add - same backend the web modal hits, so
 * the SMS invite, magic-link signup, activity log, and notify-fanout are
 * the same.
 */

type PartyRole =
  | 'realtor'
  | 'co_realtor'
  | 'buyer'
  | 'seller'
  | 'attorney'
  | 'inspector'
  | 'lender'
  | 'appraiser'
  | 'title_agent'
  | 'mortgage_broker'
  | 'property_manager'
  | 'other';

/** The roles to offer, worded for this kind of deal (same list as the web). */
function partyRolesFor(flavor: DealFlavor): { id: PartyRole; label: string; hint: string }[] {
  const t = dealType(flavor);
  return [
    {
      id: 'co_realtor',
      label: 'Co-realtor',
      hint: 'Another agent - your firm or a cross-firm co-op agent.',
    },
    { id: 'realtor', label: 'Realtor', hint: 'Lead agent on this deal.' },
    {
      id: 'buyer',
      label: t.lease ? 'Tenant' : 'Buyer',
      hint: t.lease
        ? 'Another tenant on the lease (a co-tenant, partner, or guarantor).'
        : 'Second buyer (spouse, partner, co-purchaser).',
    },
    {
      id: 'seller',
      label: t.lease ? 'Landlord' : 'Seller',
      hint: t.lease ? 'The owner leasing the property.' : 'Seller or selling party.',
    },
    { id: 'attorney', label: 'Attorney', hint: t.lease ? 'Lease counsel.' : 'Closing or real-estate counsel.' },
    {
      id: 'inspector',
      label: 'Inspector',
      hint: t.commercial ? 'Property condition or environmental inspector.' : 'Property inspector.',
    },
    { id: 'lender', label: 'Lender', hint: t.commercial ? 'Commercial lender.' : 'Mortgage lender.' },
    { id: 'appraiser', label: 'Appraiser', hint: t.commercial ? 'Commercial appraiser.' : 'Home appraiser.' },
    { id: 'title_agent', label: 'Title agent', hint: 'Title search, insurance and closing.' },
    { id: 'mortgage_broker', label: 'Mortgage broker', hint: 'Independent broker shopping the loan.' },
    { id: 'property_manager', label: 'Property manager', hint: 'Manages the property for the owner.' },
    {
      id: 'other',
      label: 'Other',
      hint: t.commercial
        ? 'Surveyor, architect, contractor - anyone else on the deal.'
        : 'Someone else involved in the deal.',
    },
  ];
}

export default function AddPartyScreen() {
  const { id: searchId } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { data: search } = useSearch(searchId);
  const { data: houses } = useHouses(searchId);
  const flavor: DealFlavor = (search as any) ?? null;
  const lease = dealType(flavor).lease;
  const terms = dealTerms(flavor);
  const PARTY_ROLES = partyRolesFor(flavor);
  const houseList = ((houses ?? []) as any[]).filter((h) => h?.id && h?.address);

  const [role, setRole] = useState<PartyRole>('co_realtor');
  // A cross-firm co-op agent usually represents the OPPOSITE side from us:
  // on our buyer/tenant deal they're on the seller/landlord side, and vice
  // versa. Seeded once the deal loads; the realtor can change it.
  const [represents, setRepresents] = useState<'' | 'buyer' | 'seller'>('');
  const [representsTouched, setRepresentsTouched] = useState(false);
  useEffect(() => {
    if (representsTouched || !search) return;
    const k = (search as any).kind;
    setRepresents(k === 'buyer' ? 'seller' : k === 'seller' ? 'buyer' : '');
  }, [search, representsTouched]);
  const [houseId, setHouseId] = useState<string>('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  // What this party can see starts from the same role defaults as the web
  // (a co-realtor or attorney sees everything, an inspector only dates...).
  const initial = defaultPartyPermissions('co_realtor');
  const [docs, setDocs] = useState(initial.can_view_documents);
  const [fin, setFin] = useState(initial.can_view_financials);
  const [msgs, setMsgs] = useState(initial.can_view_messages);
  const [dates, setDates] = useState(initial.can_view_dates);
  useEffect(() => {
    const d = defaultPartyPermissions(role);
    setDocs(d.can_view_documents);
    setFin(d.can_view_financials);
    setMsgs(d.can_view_messages);
    setDates(d.can_view_dates);
  }, [role]);
  const [submitting, setSubmitting] = useState(false);
  // Whether the user has typed anything yet — so auto-fill never clobbers input.
  const [touched, setTouched] = useState(false);

  // Auto-populate: if the realtor picks "Attorney" and this deal already has an
  // attorney on file, prefill their name + email instead of re-typing it.
  useEffect(() => {
    if (touched || role !== 'attorney' || !searchId) return;
    let alive = true;
    (async () => {
      const { data } = (await supabase
        .from('client_searches')
        .select('attorney_name, attorney_email')
        .eq('id', searchId)
        .maybeSingle()) as { data: any };
      if (!alive || !data) return;
      if (!name && data.attorney_name) setName(data.attorney_name);
      if (!email && data.attorney_email) setEmail(data.attorney_email);
    })();
    return () => {
      alive = false;
    };
  }, [role, searchId, touched, name, email]);

  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const canSubmit = !!searchId && emailOk && !submitting;

  const submit = async () => {
    if (!searchId) return;
    if (!emailOk) {
      toast.show('Enter their email - it is how they get access to the deal.', { variant: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const apiBase =
        (process.env.EXPO_PUBLIC_API_URL as string | undefined) ||
        'https://realtorportal.parallelstudios.co';
      const r = await fetch(`${apiBase}/api/participants/add`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          search_id: searchId,
          role,
          represents: role === 'co_realtor' && represents ? represents : undefined,
          house_id:
            houseId && (role === 'buyer' || role === 'seller' || role === 'co_realtor')
              ? houseId
              : undefined,
          name: name.trim() || undefined,
          email: email.trim().toLowerCase() || undefined,
          phone: phone.trim() || undefined,
          can_view_documents: docs,
          can_view_financials: fin,
          can_view_messages: msgs,
          can_view_dates: dates,
        }),
      });
      const raw = await r.text();
      let json: any = null;
      try {
        json = raw ? JSON.parse(raw) : null;
      } catch {}
      if (!r.ok || !json?.ok) {
        throw new Error(json?.error || `Failed (HTTP ${r.status}).`);
      }
      // Refresh the participants list on the deal screen.
      queryClient.invalidateQueries({ queryKey: ['deal-participants', searchId] });
      queryClient.invalidateQueries({ queryKey: ['search', searchId] });
      const sentBits: string[] = [];
      if (json.notify?.sms?.ok) sentBits.push('Text');
      if (json.notify?.email?.ok) sentBits.push('Email');
      const sent =
        sentBits.length > 0 ? ` - ${sentBits.join(' + ')} sent` : '';
      toast.show(`Added ${name || email || phone}${sent}.`, {
        variant: 'success',
      });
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
          Add party
        </Text>
        <View style={{ width: 28 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            Role
          </Text>
          <View style={styles.roleGrid}>
            {PARTY_ROLES.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => setRole(r.id)}
                style={[
                  styles.rolePill,
                  {
                    backgroundColor:
                      role === r.id ? colors.primary : colors.surface,
                    borderColor:
                      role === r.id ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: role === r.id ? '#fff' : colors.text,
                    fontWeight: '600',
                    fontSize: 13,
                  }}
                >
                  {r.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            {PARTY_ROLES.find((r) => r.id === role)?.hint}
          </Text>

          {role === 'co_realtor' ? (
            <>
              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 22 }]}>
                Represents
              </Text>
              <View style={styles.roleGrid}>
                {(
                  [
                    { id: 'buyer', label: (lease ? 'Tenant' : 'Buyer') + "'s side" },
                    { id: 'seller', label: (lease ? 'Landlord' : 'Seller') + "'s side" },
                  ] as const
                ).map((o) => {
                  const on = represents === o.id;
                  return (
                    <Pressable
                      key={o.id}
                      onPress={() => {
                        setRepresentsTouched(true);
                        setRepresents(on ? '' : o.id);
                      }}
                      style={[
                        styles.rolePill,
                        {
                          backgroundColor: on ? colors.primary : colors.surface,
                          borderColor: on ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '600', fontSize: 13 }}>
                        {o.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                Cross-firm co-op agents usually represent the opposite side from you.
              </Text>
            </>
          ) : null}

          {(role === 'buyer' || role === 'seller' || role === 'co_realtor') && houseList.length > 0 ? (
            <>
              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 22 }]}>
                Which {terms.property} is this for? (optional)
              </Text>
              <View style={{ gap: 8 }}>
                {[{ id: '', address: 'All ' + terms.properties + ' on this deal' }, ...houseList].map((h: any) => {
                  const on = houseId === h.id;
                  return (
                    <Pressable
                      key={h.id || 'all'}
                      onPress={() => setHouseId(h.id)}
                      style={[
                        styles.houseRow,
                        {
                          borderColor: on ? colors.primary : colors.border,
                          backgroundColor: on ? colors.primary + '14' : colors.surface,
                        },
                      ]}
                    >
                      <Ionicons
                        name={on ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={on ? colors.primary : colors.textSecondary}
                      />
                      <Text style={{ flex: 1, color: colors.text, fontSize: 14 }} numberOfLines={1}>
                        {h.address}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                Scopes them to one {terms.property} - their view shows only that {terms.property}.
              </Text>
            </>
          ) : null}

          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 22 }]}>
            Name
          </Text>
          <TextInput
            value={name}
            onChangeText={(t) => {
              setTouched(true);
              setName(t);
            }}
            placeholder="Full name"
            placeholderTextColor={colors.textSecondary}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
          />

          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 16 }]}>
            Phone (optional)
          </Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="(555) 123-4567"
            placeholderTextColor={colors.textSecondary}
            keyboardType="phone-pad"
            autoComplete="tel"
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
          />
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            We&apos;ll also text them the deal link. US numbers in any format are fine.
          </Text>

          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 16 }]}>
            Email
          </Text>
          <TextInput
            value={email}
            onChangeText={(t) => {
              setTouched(true);
              setEmail(t);
            }}
            placeholder="jane@example.com"
            placeholderTextColor={colors.textSecondary}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
          />
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            How they get access to the deal. If they already have a Realtor Portal
            account we&apos;ll link this party to it.
          </Text>

          <View style={[styles.fieldset, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text style={[styles.fieldsetLabel, { color: colors.textSecondary }]}>
              What this party can see
            </Text>
            <ToggleRow label="Important dates" value={dates} onValueChange={setDates} colors={colors} />
            <ToggleRow label="Documents" value={docs} onValueChange={setDocs} colors={colors} />
            <ToggleRow label="Financials" value={fin} onValueChange={setFin} colors={colors} />
            <ToggleRow label="Messages" value={msgs} onValueChange={setMsgs} colors={colors} />
          </View>

          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            style={[
              styles.submit,
              {
                backgroundColor: canSubmit ? colors.primary : colors.border,
              },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitLabel}>Add party</Text>
            )}
          </Pressable>
          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ToggleRow({
  label,
  value,
  onValueChange,
  colors,
}: {
  label: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  colors: any;
}) {
  return (
    <View style={styles.toggleRow}>
      <Text style={[styles.toggleLabel, { color: colors.text }]}>{label}</Text>
      <Switch value={value} onValueChange={onValueChange} />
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
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0,
    marginBottom: 8,
  },
  hint: { fontSize: 12, marginTop: 6 },
  roleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  houseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderRadius: 12,
  },
  rolePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  fieldset: {
    marginTop: 22,
    padding: 14,
    borderWidth: 1,
    borderRadius: 14,
  },
  fieldsetLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0,
    marginBottom: 8,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  toggleLabel: { fontSize: 15 },
  submit: {
    marginTop: 22,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  submitLabel: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
