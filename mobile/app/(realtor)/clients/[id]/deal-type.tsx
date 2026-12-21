import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from '@/lib/theme';
import { useSearch } from '@/lib/queries';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Toast';
import { humanError } from '@/lib/humanError';
import { DealTypePicker, DEFAULT_DEAL_TYPE, type DealTypeValue } from '@/components/DealTypePicker';
import { dealType } from '@/lib/dealKind';

/**
 * Change what kind of deal this is after it started — the phone twin of the
 * web "Change deal type" dialog. Phase names, the numbers tracked, key-date
 * suggestions and what everyone reads follow the new type at once; nothing
 * already entered is lost.
 */
export default function DealTypeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data: search, isLoading } = useSearch(id);
  const [type, setType] = useState<DealTypeValue>(DEFAULT_DEAL_TYPE);
  const [initial, setInitial] = useState<DealTypeValue>(DEFAULT_DEAL_TYPE);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!search) return;
    const s: any = search;
    const t = dealType(s);
    const v: DealTypeValue = {
      kind: t.side,
      transaction_type: t.lease ? 'lease' : 'sale',
      property_class: t.commercial ? 'commercial' : 'residential',
      property_type: s.property_type ?? null,
    };
    setType(v);
    setInitial(v);
  }, [search?.id]);

  const changed =
    type.kind !== initial.kind ||
    type.transaction_type !== initial.transaction_type ||
    type.property_class !== initial.property_class ||
    (type.property_type || null) !== (initial.property_type || null);

  const save = async () => {
    if (!search) return;
    setSaving(true);
    try {
      await apiFetch(`/api/deals/${(search as any).id}/type`, { method: 'POST', body: type });
      queryClient.invalidateQueries({ queryKey: ['search', id] });
      queryClient.invalidateQueries({ queryKey: ['realtorDeals'] });
      queryClient.invalidateQueries({ queryKey: ['activities', id] });
      toast.show('Deal type updated.', { variant: 'success' });
      router.back();
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !search) {
    return (
      <SafeAreaView style={[s.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.background }]}>
      <View style={[s.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[s.headerTitle, { color: colors.text }]}>Deal type</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={[s.intro, { color: colors.textSecondary }]}>
          Phase names, the numbers you track, key dates, and what everyone on the deal reads all follow the deal
          type. Nothing already entered is lost.
        </Text>
        <DealTypePicker value={type} onChange={setType} />
        <Pressable
          onPress={save}
          disabled={!changed || saving}
          style={({ pressed }) => [
            s.saveBtn,
            { backgroundColor: colors.primary, opacity: !changed || saving ? 0.5 : pressed ? 0.8 : 1 },
          ]}
        >
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveBtnText}>Save deal type</Text>}
        </Pressable>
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
  intro: { fontSize: 14, lineHeight: 20 },
  saveBtn: { marginTop: 24, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
