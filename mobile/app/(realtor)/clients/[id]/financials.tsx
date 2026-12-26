import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router, Tabs } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from '@/lib/theme';
import { useSearch } from '@/lib/queries';
import { apiFetch } from '@/lib/api';
import { humanError } from '@/lib/humanError';
import { useToast } from '@/components/Toast';
import { DateField } from '@/components/DateField';
import {
  LEASE_TYPES,
  RENT_BASES,
  dealType,
  defaultRentBasis,
  formatRent,
  leaseEndFrom,
  totalLeaseValue,
} from '@/lib/dealKind';

/**
 * The deal's numbers — price, deposit, and commission on a sale; rent and
 * lease terms on a lease. Saves through the same validation, key-date sync
 * and activity log as the web Numbers dialog (/api/deals/[id]/numbers).
 */
export default function FinancialsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: search, isLoading } = useSearch(id);
  const [saving, setSaving] = useState(false);

  const [agreed, setAgreed] = useState('');
  const [closing, setClosing] = useState('');
  const [earnest, setEarnest] = useState('');
  const [commission, setCommission] = useState('');
  const [commissionFlat, setCommissionFlat] = useState('');
  const [contractUrl, setContractUrl] = useState('');
  const [notes, setNotes] = useState('');
  // Lease terms.
  const [rent, setRent] = useState('');
  const [basis, setBasis] = useState('month');
  const [term, setTerm] = useState('');
  const [leaseStart, setLeaseStart] = useState('');
  const [leaseEnd, setLeaseEnd] = useState('');
  const [signing, setSigning] = useState('');
  const [leaseType, setLeaseType] = useState('');
  const [leasedSf, setLeasedSf] = useState('');
  const [deposit, setDeposit] = useState('');
  const [ti, setTi] = useState('');
  const [freeRent, setFreeRent] = useState('');
  const [escalation, setEscalation] = useState('');

  useEffect(() => {
    if (!search) return;
    const s: any = search;
    const str = (v: any) => (v === null || v === undefined ? '' : String(v));
    setAgreed(str(s.agreed_price));
    setClosing(str(s.closing_amount));
    setEarnest(str(s.earnest_money));
    setCommission(str(s.commission_pct));
    setCommissionFlat(str(s.commission_amount));
    setContractUrl(s.contract_url || '');
    setNotes(s.notes || '');
    setRent(str(s.lease_rate));
    setBasis(s.lease_rate_basis || defaultRentBasis(s));
    setTerm(str(s.lease_term_months));
    setLeaseStart(str(s.lease_start).slice(0, 10));
    setLeaseEnd(str(s.lease_end).slice(0, 10));
    setSigning(str(s.closing_date).slice(0, 10));
    setLeaseType(s.lease_type || '');
    setLeasedSf(str(s.leased_sf));
    setDeposit(str(s.security_deposit));
    setTi(str(s.ti_allowance_psf));
    setFreeRent(str(s.free_rent_months));
    setEscalation(str(s.rent_escalation_pct));
  }, [search?.id]);

  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const date = (v: string) => (v.trim() === '' ? null : v.trim());
  const t = dealType(search as any);

  const total = totalLeaseValue({
    rate: num(rent),
    basis,
    sf: num(leasedSf),
    termMonths: num(term),
    escalationPct: num(escalation),
    freeRentMonths: num(freeRent),
  });
  const computedEnd = leaseEndFrom(date(leaseStart), num(term));

  const handleSave = async () => {
    if (!search) return;
    const body: Record<string, any> = t.lease
      ? {
          lease_rate: num(rent),
          lease_rate_basis: basis,
          lease_term_months: num(term),
          lease_start: date(leaseStart),
          lease_end: date(leaseEnd),
          closing_date: date(signing),
          security_deposit: num(deposit),
          free_rent_months: num(freeRent),
          rent_escalation_pct: num(escalation),
          commission_pct: num(commission),
          commission_amount: num(commissionFlat),
          contract_url: contractUrl.trim() || null,
          notes: notes.trim() || null,
          ...(t.commercial
            ? { lease_type: leaseType || null, leased_sf: num(leasedSf), ti_allowance_psf: num(ti) }
            : {}),
        }
      : {
          agreed_price: num(agreed),
          closing_amount: num(closing),
          earnest_money: num(earnest),
          commission_pct: num(commission),
          commission_amount: num(commissionFlat),
          contract_url: contractUrl.trim() || null,
          notes: notes.trim() || null,
        };
    setSaving(true);
    try {
      await apiFetch(`/api/deals/${(search as any).id}/numbers`, { method: 'POST', body });
      queryClient.invalidateQueries({ queryKey: ['search', id] });
      queryClient.invalidateQueries({ queryKey: ['importantDates', id] });
      queryClient.invalidateQueries({ queryKey: ['realtorDeals'] });
      toast.show(t.lease ? 'Lease terms saved.' : 'Deal updated.', { variant: 'success' });
      router.back();
    } catch (err: any) {
      toast.show(humanError(err), { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !search) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  const title = t.lease ? 'Lease terms' : 'Financials & contract';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <Tabs.Screen options={{ title: t.lease ? 'Lease terms' : 'Numbers' }} />
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>{title}</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {t.lease ? (
          <>
            <Row>
              <FieldBlock colors={colors} label="Agreed rent" value={rent} setValue={setRent} keyboard="decimal-pad" placeholder={t.commercial ? '28.50' : '2400'} />
              <View style={{ flex: 1 }} />
            </Row>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Quoted</Text>
            <ChipRow
              colors={colors}
              value={basis}
              onChange={setBasis}
              options={RENT_BASES.map((b) => ({ id: b.id, label: b.label }))}
            />
            {t.commercial ? (
              <>
                <Text style={[styles.label, { color: colors.textSecondary, marginTop: 14 }]}>Lease type</Text>
                <ChipRow
                  colors={colors}
                  value={leaseType}
                  onChange={(v) => setLeaseType(v === leaseType ? '' : v)}
                  options={LEASE_TYPES.map((x) => ({ id: x.id, label: x.short }))}
                />
              </>
            ) : null}
            <Row>
              {t.commercial ? (
                <FieldBlock colors={colors} label="Space (SF)" value={leasedSf} setValue={setLeasedSf} keyboard="numeric" placeholder="4500" />
              ) : null}
              <FieldBlock colors={colors} label="Term (months)" value={term} setValue={setTerm} keyboard="numeric" placeholder={t.commercial ? '60' : '12'} />
            </Row>
            <Row>
              <DateField style={{ flex: 1 }} label={t.commercial ? 'Commencement' : 'Move-in'} value={leaseStart} onChange={setLeaseStart} />
              <DateField
                style={{ flex: 1 }}
                label="Lease ends"
                value={leaseEnd}
                onChange={setLeaseEnd}
                placeholder={computedEnd || 'Pick a date'}
                hint={!leaseEnd && computedEnd ? 'Blank uses ' + computedEnd : undefined}
              />
            </Row>
            <Row>
              <DateField style={{ flex: 1 }} label="Lease signing" value={signing} onChange={setSigning} />
              <FieldBlock colors={colors} label="Annual increase (%)" value={escalation} setValue={setEscalation} keyboard="decimal-pad" placeholder={t.commercial ? '3' : '0'} />
            </Row>
            <Row>
              <FieldBlock colors={colors} label="Free rent (months)" value={freeRent} setValue={setFreeRent} keyboard="decimal-pad" placeholder="0" />
              {t.commercial ? (
                <FieldBlock colors={colors} label="TI allowance ($/SF)" value={ti} setValue={setTi} keyboard="decimal-pad" placeholder="40" />
              ) : (
                <FieldBlock colors={colors} label="Security deposit" value={deposit} setValue={setDeposit} keyboard="numeric" />
              )}
            </Row>
            {t.commercial ? (
              <FieldBlock colors={colors} label="Security deposit" value={deposit} setValue={setDeposit} keyboard="numeric" />
            ) : null}
            <Row>
              <FieldBlock colors={colors} label="Commission (%)" value={commission} setValue={setCommission} keyboard="decimal-pad" hint={total !== null ? 'Of total base rent' : undefined} />
              <FieldBlock colors={colors} label="Or flat fee" value={commissionFlat} setValue={setCommissionFlat} keyboard="numeric" />
            </Row>
            {total !== null ? (
              <View style={[styles.total, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>Total base rent over the term</Text>
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{formatRent(total, null)}</Text>
              </View>
            ) : null}
            <FieldBlock colors={colors} label="Lease link" value={contractUrl} setValue={setContractUrl} keyboard="url" placeholder="Signed lease, LOI, or DocuSign link" />
          </>
        ) : (
          <>
            <Row>
              <FieldBlock colors={colors} label="Agreed price (USD)" value={agreed} setValue={setAgreed} keyboard="numeric" placeholder="485000" />
              <FieldBlock colors={colors} label="Closing amount" value={closing} setValue={setClosing} keyboard="numeric" />
            </Row>
            <Row>
              <FieldBlock colors={colors} label="Earnest money" value={earnest} setValue={setEarnest} keyboard="numeric" />
              <FieldBlock colors={colors} label="Commission %" value={commission} setValue={setCommission} keyboard="decimal-pad" placeholder="2.5" />
            </Row>
            <FieldBlock colors={colors} label="Or flat fee (USD)" hint="Instead of a percentage" value={commissionFlat} setValue={setCommissionFlat} keyboard="numeric" />
            <FieldBlock colors={colors} label="Contract URL" value={contractUrl} setValue={setContractUrl} keyboard="url" placeholder="Signed PDF or DocuSign envelope link" />
          </>
        )}
        <FieldBlock
          colors={colors}
          label="Internal notes"
          hint="Visible only to your firm - clients can't see this"
          value={notes}
          setValue={setNotes}
          multiline
        />

        <Pressable
          onPress={handleSave}
          disabled={saving}
          style={({ pressed }) => [
            styles.saveBtn,
            { backgroundColor: colors.primary, opacity: pressed || saving ? 0.7 : 1 },
          ]}
        >
          <Text style={styles.saveBtnText}>
            {saving ? 'Saving…' : t.lease ? 'Save lease terms' : 'Save deal details'}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

function ChipRow({
  colors,
  value,
  onChange,
  options,
}: {
  colors: ReturnType<typeof useTheme>['colors'];
  value: string;
  onChange: (v: string) => void;
  options: { id: string; label: string }[];
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              styles.chip,
              { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.surface },
            ]}
          >
            <Text style={{ color: on ? '#fff' : colors.text, fontSize: 13, fontWeight: '600' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function FieldBlock({
  colors,
  label,
  hint,
  value,
  setValue,
  keyboard,
  placeholder,
  multiline,
}: {
  colors: ReturnType<typeof useTheme>['colors'];
  label: string;
  hint?: string;
  value: string;
  setValue: (v: string) => void;
  keyboard?: 'numeric' | 'decimal-pad' | 'url' | 'default';
  placeholder?: string;
  multiline?: boolean;
}) {
  return (
    <View style={{ flex: 1, marginBottom: 14 }}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={setValue}
        keyboardType={keyboard || 'default'}
        autoCapitalize={keyboard === 'url' ? 'none' : 'sentences'}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary + '88'}
        multiline={multiline}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            minHeight: multiline ? 80 : 40,
          },
        ]}
      />
      {hint ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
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
  row: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 4 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  hint: { fontSize: 11, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth * 2 },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 14,
  },
  saveBtn: { marginTop: 12, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
