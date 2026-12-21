import React, { useEffect, useMemo, useState } from 'react';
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
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, Tabs } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from '@/lib/theme';
import { useSearch, useHouses } from '@/lib/queries';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Toast';
import { humanError } from '@/lib/humanError';
import { contractStepFor, dealTerms, dealType, propertyFacts } from '@/lib/dealKind';

/**
 * The contract step — "Go under contract" on a sale, "Mark approved" or
 * "Mark LOI signed" on a lease — the phone twin of the web dialog. One submit
 * saves the key dates, the deposit and contract link, flips the phase, adds
 * the other side's agent and owner to the chosen property only, posts the
 * milestone, and emails everyone (POST /api/deals/[id]/under-contract, the
 * same code the web runs).
 */
export default function UnderContractScreen() {
  const { id: searchId } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: search } = useSearch(searchId);
  const { data: houses, isLoading: housesLoading } = useHouses(searchId);
  const houseList = useMemo(() => (houses ?? []) as any[], [houses]);
  const flavor: any = search ?? null;
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const step = contractStepFor(flavor);
  const isBuyerSide = t.side !== 'seller';

  const [binding, setBinding] = useState<Date | null>(null);
  const [depositDue, setDepositDue] = useState<Date | null>(null);
  const [deposit, setDeposit] = useState('');
  const [diligence, setDiligence] = useState<Date | null>(null);
  const [start, setStart] = useState<Date | null>(null);
  const [closing, setClosing] = useState<Date | null>(null);
  const [contractUrl, setContractUrl] = useState('');
  const [message, setMessage] = useState('');
  const [houseId, setHouseId] = useState<string | null>(null);
  const [sellerName, setSellerName] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');
  const [agentName, setAgentName] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [agentFirm, setAgentFirm] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Start from what the deal already knows: its deposit, its lease start,
  // and (with one property) that property.
  useEffect(() => {
    if (!search) return;
    const s: any = search;
    const known = t.lease ? s.security_deposit : s.earnest_money;
    if (known != null && !deposit) setDeposit(String(known));
    if (s.lease_start && !start) setStart(new Date(String(s.lease_start).slice(0, 10) + 'T12:00:00'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(search as any)?.id]);
  useEffect(() => {
    if (!houseId && houseList.length === 1) setHouseId(houseList[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [houseList.length]);

  // The property often already knows the other side (typed earlier or filled
  // from FMLS). Prefill EMPTY fields when one is chosen.
  useEffect(() => {
    const h = houseList.find((x) => x.id === houseId);
    if (!h) return;
    if (h.seller_name && !sellerName) setSellerName(h.seller_name);
    if (h.seller_email && !sellerEmail) setSellerEmail(h.seller_email);
    if (h.seller_realtor_name && !agentName) setAgentName(h.seller_realtor_name);
    if (h.seller_realtor_email && !agentEmail) setAgentEmail(h.seller_realtor_email);
    if (h.seller_realtor_firm && !agentFirm) setAgentFirm(h.seller_realtor_firm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [houseId, houseList.length]);

  const submit = async () => {
    if (!searchId) return;
    const depositNum = deposit.trim() ? Number(deposit.replace(/[^0-9.]/g, '')) : null;
    if (depositNum !== null && !Number.isFinite(depositNum)) {
      toast.show('Enter the deposit as a number.', { variant: 'error' });
      return;
    }
    const capture = isBuyerSide && houseId;
    setSubmitting(true);
    try {
      await apiFetch(`/api/deals/${searchId}/under-contract`, {
        method: 'POST',
        body: {
          binding_date: binding ? ymd(binding) : null,
          earnest_money_due: depositDue ? ymd(depositDue) : null,
          earnest_money_amount: depositNum,
          due_diligence_end: step.diligence && diligence ? ymd(diligence) : null,
          lease_start: step.start && start ? ymd(start) : null,
          closing_date: closing ? ymd(closing) : null,
          contract_url: contractUrl.trim() || null,
          message: message.trim() || null,
          offer_house_id: capture ? houseId : null,
          seller_name: capture ? sellerName.trim() || null : null,
          seller_email: capture ? sellerEmail.trim().toLowerCase() || null : null,
          seller_realtor_name: capture ? agentName.trim() || null : null,
          seller_realtor_email: capture ? agentEmail.trim().toLowerCase() || null : null,
          seller_realtor_firm: capture ? agentFirm.trim() || null : null,
        },
      });
      // Refresh everything the deal screen reads.
      for (const key of ['search', 'houses', 'deal-participants', 'activities', 'importantDates']) {
        queryClient.invalidateQueries({ queryKey: [key, searchId] });
      }
      queryClient.invalidateQueries({ queryKey: ['clientSearches'] });
      queryClient.invalidateQueries({ queryKey: ['realtorDeals'] });
      toast.show(step.doneToast, { variant: 'success' });
      router.back();
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <Tabs.Screen options={{ title: step.title }} />
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>{step.title}</Text>
        <View style={{ width: 28 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={[styles.intro, { color: colors.textSecondary }]}>{step.intro}</Text>

          <DateField label={step.binding} value={binding} onChange={setBinding} colors={colors} />
          <DateField label={step.depositDue} value={depositDue} onChange={setDepositDue} colors={colors} />
          <Text style={[styles.label, { color: colors.textSecondary }]}>{step.depositAmount}</Text>
          <TextInput
            value={deposit}
            onChangeText={setDeposit}
            placeholder={t.lease ? (t.commercial ? '15000' : '2400') : '5000'}
            placeholderTextColor={colors.textSecondary}
            keyboardType="numeric"
            style={inputStyle}
          />
          {step.diligence ? (
            <DateField label={step.diligence} value={diligence} onChange={setDiligence} colors={colors} />
          ) : null}
          {step.start ? <DateField label={step.start} value={start} onChange={setStart} colors={colors} /> : null}
          <DateField label={step.closing} value={closing} onChange={setClosing} colors={colors} />

          <Text style={[styles.label, { color: colors.textSecondary }]}>{step.contractUrl}</Text>
          <TextInput
            value={contractUrl}
            onChangeText={setContractUrl}
            placeholder="https://…"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            keyboardType="url"
            style={inputStyle}
          />

          {isBuyerSide ? (
            <>
              <Text style={[styles.section, { color: colors.text }]}>Which {terms.property}?</Text>
              {housesLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} />
              ) : houseList.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textSecondary }]}>
                  No {terms.properties} on this deal yet — you can still save the dates.
                </Text>
              ) : (
                <View style={{ gap: 8 }}>
                  <Choice
                    selected={houseId === null}
                    title="Choose later"
                    subtitle={null}
                    onPress={() => setHouseId(null)}
                    colors={colors}
                  />
                  {houseList.map((h) => (
                    <Choice
                      key={h.id}
                      selected={houseId === h.id}
                      title={h.address}
                      subtitle={propertyFacts(h, flavor).slice(0, 3).join(' · ') || null}
                      onPress={() => setHouseId(h.id)}
                      colors={colors}
                    />
                  ))}
                </View>
              )}

              {houseId ? (
                <>
                  <Text style={[styles.section, { color: colors.text }]}>{step.otherSideQuestion} (optional)</Text>
                  <TextInput value={agentName} onChangeText={setAgentName} placeholder={step.agentLabel + ' name'} placeholderTextColor={colors.textSecondary} autoCapitalize="words" style={inputStyle} />
                  <TextInput value={agentEmail} onChangeText={setAgentEmail} placeholder={step.agentLabel + ' email'} placeholderTextColor={colors.textSecondary} autoCapitalize="none" keyboardType="email-address" style={inputStyle} />
                  <TextInput value={agentFirm} onChangeText={setAgentFirm} placeholder={step.agentLabel + ' firm'} placeholderTextColor={colors.textSecondary} autoCapitalize="words" style={inputStyle} />
                  <TextInput value={sellerName} onChangeText={setSellerName} placeholder={step.partyLabel + ' name'} placeholderTextColor={colors.textSecondary} autoCapitalize="words" style={inputStyle} />
                  <TextInput value={sellerEmail} onChangeText={setSellerEmail} placeholder={step.partyLabel + ' email'} placeholderTextColor={colors.textSecondary} autoCapitalize="none" keyboardType="email-address" style={inputStyle} />
                  <Text style={[styles.hint, { color: colors.textSecondary }]}>
                    We&apos;ll invite the {step.agentLabel.toLowerCase()} (and {step.partyLabel.toLowerCase()}, if given) to this one{' '}
                    {terms.property} only - they never see your client&apos;s other {terms.properties}.
                  </Text>
                </>
              ) : null}
            </>
          ) : null}

          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>Note to everyone (optional)</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="A line that appears in the email to all parties."
            placeholderTextColor={colors.textSecondary}
            multiline
            style={[...inputStyle, { minHeight: 80 }]}
          />

          <Pressable
            onPress={submit}
            disabled={submitting}
            style={[styles.submit, { backgroundColor: colors.primary, opacity: submitting ? 0.7 : 1 }]}
          >
            {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitLabel}>{step.submit}</Text>}
          </Pressable>
          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** A picked date as YYYY-MM-DD in the phone's own time zone. */
function ymd(d: Date): string {
  const pad = (n: number) => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function DateField({
  label,
  value,
  onChange,
  colors,
}: {
  label: string;
  value: Date | null;
  onChange: (d: Date | null) => void;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          onPress={() => setOpen((v) => !v)}
          style={[styles.input, { flex: 1, marginBottom: 0, borderColor: colors.border, backgroundColor: colors.surface }]}
          accessibilityRole="button"
          accessibilityLabel={label}
        >
          <Text style={{ color: value ? colors.text : colors.textSecondary, fontSize: 16 }}>
            {value ? value.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Pick a date'}
          </Text>
        </Pressable>
        {value ? (
          <Pressable
            onPress={() => onChange(null)}
            style={[styles.clear, { borderColor: colors.border }]}
            accessibilityLabel={'Clear ' + label}
          >
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <DateTimePicker
          value={value || new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(e: DateTimePickerEvent, d?: Date) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (e.type === 'set' && d) onChange(d);
          }}
        />
      ) : null}
    </View>
  );
}

function Choice({
  selected,
  title,
  subtitle,
  onPress,
  colors,
}: {
  selected: boolean;
  title: string;
  subtitle: string | null;
  onPress: () => void;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.houseRow,
        {
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primary + '14' : colors.surface,
        },
      ]}
    >
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={selected ? colors.primary : colors.textSecondary}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.houseAddr, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Text style={[styles.housePrice, { color: colors.textSecondary }]}>{subtitle}</Text> : null}
      </View>
    </Pressable>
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
  label: { fontSize: 13, fontWeight: '600', marginBottom: 8 },
  section: { fontSize: 15, fontWeight: '600', marginTop: 20, marginBottom: 10 },
  hint: { fontSize: 12, marginTop: 4 },
  empty: { fontSize: 13, fontStyle: 'italic', paddingVertical: 8 },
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
    marginBottom: 10,
  },
  clear: {
    width: 46,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submit: { marginTop: 22, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  submitLabel: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
