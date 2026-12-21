import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import { humanError } from '@/lib/humanError';
import { uploadDealDocument, type DocVisibility } from '@/lib/documents';
import { useSearch } from '@/lib/queries';
import { documentFoldersFor } from '@/lib/dealKind';
import { Button } from '@/components/ui';

/**
 * Share a document on a deal from the phone. Same path as the web uploader:
 * the server hands out a one-time upload slot for the deal's folder, the
 * bytes go straight to storage, and the server saves the record, logs it and
 * emails the people who can see it. Works for anyone with document access on
 * the deal — including a realtor on another firm's deal.
 */
export default function UploadDocumentScreen() {
  const { id: searchId } = useLocalSearchParams<{ id: string }>();
  const { userProfile } = useAuth();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [picked, setPicked] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [uploading, setUploading] = useState(false);
  const [step, setStep] = useState('');
  const [done, setDone] = useState(false);
  const [folder, setFolder] = useState<string>('General');
  // The folders for THIS kind of deal (Lease / Application on a rental, Due
  // diligence / Financials on a commercial sale, ...), General first.
  const { data: dealRow } = useSearch(searchId);
  const flavorFolders = documentFoldersFor((dealRow as any) ?? null);
  const folders = ['General', ...flavorFolders.filter((f) => f !== 'General')];
  const [visibility, setVisibility] = useState<DocVisibility>('everyone');
  const [hostFirmId, setHostFirmId] = useState<string | null>(null);

  type Party = { key: string; label: string; userId: string | null; email: string | null };
  const [parties, setParties] = useState<Party[]>([]);
  const [chosen, setChosen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let alive = true;
    (async () => {
      const collected: Party[] = [];
      const seen = new Set<string>();
      const push = (p: Party) => {
        const k = (p.userId || p.email || p.label).toLowerCase();
        if (seen.has(k)) return;
        seen.add(k);
        collected.push(p);
      };
      const { data: search } = (await supabase
        .from('client_searches')
        .select('firm_id, client_id, attorney_email, attorney_name')
        .eq('id', searchId)
        .maybeSingle()) as { data: any };
      if (alive) setHostFirmId(search?.firm_id ?? null);
      if (search?.client_id) {
        const { data: c } = (await supabase
          .from('users')
          .select('id, full_name, email')
          .eq('id', search.client_id)
          .maybeSingle()) as { data: any };
        if (c) push({ key: 'user:' + c.id, label: (c.full_name || c.email || 'Client') + ' (client)', userId: c.id, email: c.email ?? null });
      }
      if (search?.attorney_email) {
        push({
          key: 'email:' + String(search.attorney_email).toLowerCase(),
          label: (search.attorney_name || search.attorney_email) + ' (attorney)',
          userId: null,
          email: search.attorney_email,
        });
      }
      const { data: participants } = (await supabase
        .from('deal_participants')
        .select('user_id, external_email, external_name, role')
        .eq('search_id', searchId)) as { data: any[] | null };
      for (const p of participants || []) {
        const label = (p.external_name || p.external_email || 'Party') + ' (' + String(p.role).replace(/_/g, ' ') + ')';
        push({
          key: p.user_id ? 'user:' + p.user_id : 'email:' + String(p.external_email || label).toLowerCase(),
          label,
          userId: p.user_id ?? null,
          email: p.external_email ?? null,
        });
      }
      if (alive) setParties(collected);
    })();
    return () => {
      alive = false;
    };
  }, [searchId]);

  // "Team only" means the host firm's team, so only its own staff get it.
  const isHostStaff = !!userProfile?.firm_id && !!hostFirmId && userProfile.firm_id === hostFirmId;

  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    if (!result.canceled && result.assets?.[0]) {
      setPicked(result.assets[0]);
      setDone(false);
    }
  };

  const upload = async () => {
    if (!picked || !searchId) return;
    if (visibility === 'restricted' && !parties.some((p) => chosen[p.key])) {
      toast.show('Pick at least one person to share with.', { variant: 'error' });
      return;
    }
    setUploading(true);
    setDone(false);
    try {
      const res = await uploadDealDocument({
        searchId: searchId as string,
        file: { uri: picked.uri, name: picked.name, mimeType: picked.mimeType ?? null, size: picked.size ?? null },
        visibility,
        folder,
        recipients:
          visibility === 'restricted'
            ? parties.filter((p) => chosen[p.key]).map((p) => ({ userId: p.userId, email: p.userId ? null : p.email }))
            : [],
        onStep: setStep,
      });
      queryClient.invalidateQueries({ queryKey: ['documents', searchId] });
      queryClient.invalidateQueries({ queryKey: ['activities', searchId] });
      setDone(true);
      toast.show(
        res.notified > 0 ? `Shared — ${res.notified} ${res.notified === 1 ? 'person was' : 'people were'} emailed.` : 'Document shared.',
        { variant: 'success' }
      );
      setTimeout(() => router.back(), 600);
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setUploading(false);
      setStep('');
    }
  };

  const options: { v: DocVisibility; t: string; d: string }[] = [
    { v: 'everyone', t: 'Everyone on the deal', d: 'Client, attorney and everyone added who can see documents' },
    ...(isHostStaff ? [{ v: 'firm' as DocVisibility, t: 'My team only', d: 'Private to your firm' }] : []),
    { v: 'restricted', t: 'Specific people', d: 'Only who you pick' },
  ];

  return (
    <SafeAreaView style={[st.container, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
        <Text style={[st.title, { color: colors.text }]}>Share a document</Text>
        <Text style={[st.subtitle, { color: colors.textSecondary }]}>
          Contracts, disclosures, inspection reports — everyone you choose gets an email with a link.
        </Text>

        <Pressable
          onPress={pickFile}
          disabled={uploading}
          style={[st.pickBox, { borderColor: colors.border, backgroundColor: colors.surface }]}
        >
          <Ionicons name={picked ? 'document-text' : 'cloud-upload-outline'} size={26} color={colors.textSecondary} />
          <Text style={[st.pickText, { color: colors.text }]} numberOfLines={2}>
            {picked ? picked.name : 'Choose a file'}
          </Text>
          {picked?.size ? (
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
              {(picked.size / 1024).toFixed(0)} KB · tap to change
            </Text>
          ) : null}
        </Pressable>

        <Text style={[st.label, { color: colors.text }]}>Folder</Text>
        <View style={st.chips}>
          {folders.map((f) => {
            const on = folder === f;
            return (
              <Pressable
                key={f}
                onPress={() => setFolder(f)}
                disabled={uploading}
                style={[st.chip, { borderColor: on ? colors.text : colors.border, backgroundColor: on ? colors.text : colors.surface }]}
              >
                <Text style={{ color: on ? '#fff' : colors.text, fontSize: 13, fontWeight: '500' }}>{f}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[st.label, { color: colors.text }]}>Who can see this?</Text>
        {options.map((opt) => {
          const on = visibility === opt.v;
          return (
            <Pressable
              key={opt.v}
              onPress={() => setVisibility(opt.v)}
              disabled={uploading}
              style={[st.option, { borderColor: on ? colors.text : colors.border, backgroundColor: colors.surface }]}
            >
              <View style={[st.radio, { borderColor: on ? colors.text : colors.border }]}>
                {on ? <View style={[st.radioDot, { backgroundColor: colors.text }]} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[st.optTitle, { color: colors.text }]}>{opt.t}</Text>
                <Text style={[st.optSub, { color: colors.textSecondary }]}>{opt.d}</Text>
              </View>
            </Pressable>
          );
        })}

        {visibility === 'restricted' ? (
          <View style={[st.partyBox, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            {parties.length === 0 ? (
              <Text style={[st.optSub, { color: colors.textSecondary }]}>No one else is on this deal yet.</Text>
            ) : (
              parties.map((p) => (
                <Pressable key={p.key} onPress={() => setChosen((prev) => ({ ...prev, [p.key]: !prev[p.key] }))} style={st.partyRow}>
                  <Ionicons name={chosen[p.key] ? 'checkbox' : 'square-outline'} size={20} color={chosen[p.key] ? colors.text : colors.textSecondary} />
                  <Text style={[st.partyLabel, { color: colors.text }]}>{p.label}</Text>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        <Button
          label={done ? 'Shared' : uploading ? step || 'Uploading…' : 'Share document'}
          onPress={upload}
          disabled={!picked || uploading || done}
          style={{ marginTop: 20 }}
        />
        {uploading ? <ActivityIndicator style={{ marginTop: 12 }} color={colors.textSecondary} /> : null}
        <Button label="Cancel" variant="ghost" onPress={() => router.back()} disabled={uploading} style={{ marginTop: 6 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  container: { flex: 1 },
  body: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 24, fontWeight: '600', letterSpacing: -0.3 },
  subtitle: { fontSize: 14, marginTop: 6, marginBottom: 20, lineHeight: 20 },
  pickBox: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 16, paddingVertical: 28, paddingHorizontal: 16, alignItems: 'center', gap: 6 },
  pickText: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  label: { fontSize: 13, fontWeight: '600', marginTop: 22, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 8 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
  optTitle: { fontSize: 15, fontWeight: '500' },
  optSub: { fontSize: 13, marginTop: 2 },
  partyBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, gap: 12 },
  partyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  partyLabel: { fontSize: 15, flex: 1 },
});
