import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  Alert,
  SafeAreaView,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useLocalSearchParams, router, Tabs } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { useLogActivity } from '@/lib/mutations';
import { useHouse, useSearch } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/Toast';
import { humanError } from '@/lib/humanError';
import {
  COMMERCIAL_PROPERTY_TYPES,
  LEASE_TYPES,
  RENT_BASES,
  dealTerms,
  dealType,
  defaultRentBasis,
  houseFieldPlan,
  type DealFlavor,
} from '@/lib/dealKind';
import { cleanCommercialHouseFields } from '@/lib/houseFields';

/**
 * Realtor adds (or, with ?houseId=, edits) a property on a deal — a home, a
 * commercial building, a space for lease, a rental, or the client's own
 * listing. The fields follow
 * the deal (same plan as the web Add-a-property dialog): beds and baths on a
 * home, rent and lease type on a lease, NOI and cap rate on an investment
 * sale, clear height on a warehouse.
 *
 * Features:
 *   - FMLS number → every field fills itself (paid add-on; server enforces).
 *   - Photo upload (camera or library) → Supabase Storage `house-photos`.
 *   - Listing URL parser: /api/url/preview fills the photo, address and
 *     description when they're still empty.
 *
 * UI: sticky footer for the Save button so it doesn't drift off-screen with
 * the keyboard or a long scroll.
 */
export default function AddHouseScreen() {
  const { id: searchId, houseId: editId } = useLocalSearchParams<{ id: string; houseId?: string }>();
  const { user, userProfile } = useAuth();
  const { colors } = useTheme();
  const logActivity = useLogActivity();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data: search } = useSearch(searchId);
  const { data: editingHouse } = useHouse(editId || null);
  const editing = !!editId;
  const flavor: DealFlavor = (search as any) ?? null;
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const isListing = t.side === 'seller';

  const [address, setAddress] = useState('');
  const [listingUrl, setListingUrl] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [price, setPrice] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [bathrooms, setBathrooms] = useState('');
  const [squareFeet, setSquareFeet] = useState('');
  const [notes, setNotes] = useState('');
  // Commercial facts and rent (migration 0076).
  const [propertyType, setPropertyType] = useState('');
  const [units, setUnits] = useState('');
  const [buildingClass, setBuildingClass] = useState('');
  const [zoning, setZoning] = useState('');
  const [noi, setNoi] = useState('');
  const [capRate, setCapRate] = useState('');
  const [occupancy, setOccupancy] = useState('');
  const [rent, setRent] = useState('');
  const [rentBasis, setRentBasis] = useState<string | null>(null);
  const [leaseType, setLeaseType] = useState('');
  const [opex, setOpex] = useState('');
  const [parking, setParking] = useState('');
  const [clearHeight, setClearHeight] = useState('');
  const [docks, setDocks] = useState('');
  const [yearBuilt, setYearBuilt] = useState('');
  const [lotAcres, setLotAcres] = useState('');

  const [saving, setSaving] = useState(false);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [parsingUrl, setParsingUrl] = useState(false);
  const [pulledFromListing, setPulledFromListing] = useState(false);
  // FMLS autofill - type the listing number once and every field fills
  // itself. Mirror of the web Add-a-property dialog.
  const [fmlsNum, setFmlsNum] = useState('');
  const [fmlsBusy, setFmlsBusy] = useState(false);
  const [fmlsMeta, setFmlsMeta] = useState<{
    mls_number: string;
    listing_status: string | null;
    listed_at: string | null;
    seller_realtor_name: string | null;
    seller_realtor_email: string | null;
    seller_realtor_firm: string | null;
    year_built: number | null;
    lot_acres: number | null;
    annual_taxes: number | null;
    hoa_fee: number | null;
    hoa_frequency: string | null;
  } | null>(null);

  // A commercial deal's own property type is the natural default.
  useEffect(() => {
    if (editing) return;
    const dealPt = (search as any)?.property_type;
    if (dealPt && !propertyType) setPropertyType(dealPt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(search as any)?.id]);

  // Edit mode: start from the property's current values (once).
  const [prefilled, setPrefilled] = useState(false);
  useEffect(() => {
    const h: any = editingHouse;
    if (!editing || !h || prefilled) return;
    const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
    setAddress(str(h.address));
    setListingUrl(str(h.listing_url));
    setPhotoUrl(str(h.photo_url));
    setPrice(str(h.list_price));
    setBedrooms(str(h.bedrooms));
    setBathrooms(str(h.bathrooms));
    setSquareFeet(str(h.square_feet));
    setNotes(str(h.notes));
    setPropertyType(str(h.property_type));
    setUnits(str(h.units));
    setBuildingClass(str(h.building_class));
    setZoning(str(h.zoning));
    setNoi(str(h.noi));
    setCapRate(str(h.cap_rate));
    setOccupancy(str(h.occupancy_pct));
    setRent(str(h.lease_rate));
    setRentBasis(h.lease_rate_basis || null);
    setLeaseType(str(h.lease_type));
    setOpex(str(h.opex_psf));
    setParking(str(h.parking_spaces));
    setClearHeight(str(h.clear_height_ft));
    setDocks(str(h.loading_docks));
    setYearBuilt(str(h.year_built));
    setLotAcres(str(h.lot_acres));
    setPrefilled(true);
  }, [editing, editingHouse, prefilled]);

  const plan = houseFieldPlan(flavor, propertyType);
  const basis = rentBasis || defaultRentBasis(flavor);
  const title = editing
    ? 'Edit ' + (isListing ? 'listing' : terms.property)
    : isListing
      ? 'Add your listing'
      : t.key === 'res_sale'
        ? 'Add a home'
        : 'Add a ' + terms.property;

  const apiBase = (
    (process.env.EXPO_PUBLIC_API_URL as string | undefined) ||
    'https://realtorportal.parallelstudios.co'
  ).replace(/\/$/, '');

  // -------------------------------------------------------------------------
  // Photo upload
  // -------------------------------------------------------------------------

  /**
   * Take an ImagePicker asset, upload it to the `house-photos` bucket under
   * `{firm_id}/{search_id}/{timestamp}-{filename}`, and stash the public URL
   * in state. On error: surface a toast and leave photoUrl unchanged.
   */
  const uploadPickedImage = async (asset: ImagePicker.ImagePickerAsset) => {
    if (!searchId || !userProfile?.firm_id) return;
    setPickingPhoto(true);
    try {
      const guessedExt = (() => {
        const fromName = asset.fileName?.split('.').pop();
        if (fromName) return fromName.toLowerCase();
        const fromUri = asset.uri.split('.').pop();
        if (fromUri && fromUri.length <= 5) return fromUri.toLowerCase();
        return 'jpg';
      })();
      const fileName = (asset.fileName || `photo.${guessedExt}`).replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${userProfile.firm_id}/${searchId}/${Date.now()}-${fileName}`;

      const base64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

      const contentType =
        asset.mimeType ||
        (guessedExt === 'png' ? 'image/png' : guessedExt === 'webp' ? 'image/webp' : 'image/jpeg');

      const { error: uploadError } = await supabase.storage
        .from('house-photos')
        .upload(storagePath, bytes, {
          contentType,
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { data: pub } = supabase.storage.from('house-photos').getPublicUrl(storagePath);
      if (!pub?.publicUrl) throw new Error('Could not get public URL for uploaded photo.');

      setPhotoUrl(pub.publicUrl);
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setPickingPhoto(false);
    }
  };

  const pickFromLibrary = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.show('Allow photo library access in Settings to attach a photo.', { variant: 'error' });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.8,
      exif: false,
    });
    if (!res.canceled && res.assets?.[0]) {
      await uploadPickedImage(res.assets[0]);
    }
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      toast.show('Allow camera access in Settings to take a photo.', { variant: 'error' });
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      allowsEditing: false,
      quality: 0.8,
      exif: false,
    });
    if (!res.canceled && res.assets?.[0]) {
      await uploadPickedImage(res.assets[0]);
    }
  };

  const choosePhoto = () => {
    Alert.alert('Add photo', 'Where should we get the photo from?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Take a photo', onPress: takePhoto },
      { text: 'Choose from library', onPress: pickFromLibrary },
    ]);
  };

  // -------------------------------------------------------------------------
  // FMLS number → full autofill (paid add-on; server enforces entitlement)
  // -------------------------------------------------------------------------

  const fillFromFmls = async () => {
    const mls = fmlsNum.trim();
    if (!mls) return;
    setFmlsBusy(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const r = await fetch(`${apiBase}/api/fmls/lookup?mls=${encodeURIComponent(mls)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const raw = await r.text();
      let json: any = null;
      try {
        json = raw ? JSON.parse(raw) : null;
      } catch {}
      if (!r.ok || !json?.ok) {
        toast.show(json?.error || 'FMLS lookup failed.', { variant: 'error' });
        return;
      }
      const h = json.house;
      if (h.address) setAddress(h.address);
      if (h.list_price != null) setPrice(String(h.list_price));
      if (h.bedrooms != null) setBedrooms(String(h.bedrooms));
      if (h.bathrooms != null) setBathrooms(String(h.bathrooms));
      if (h.square_feet != null) setSquareFeet(String(h.square_feet));
      if (h.photo_url) setPhotoUrl(h.photo_url);
      if (h.notes) setNotes(h.notes);
      if (h.lease_rate != null) setRent(String(h.lease_rate));
      if (h.lease_rate_basis) setRentBasis(h.lease_rate_basis);
      if (h.property_type && t.commercial && COMMERCIAL_PROPERTY_TYPES.some((x) => x.id === h.property_type)) {
        setPropertyType(h.property_type);
      }
      if (h.year_built != null) setYearBuilt(String(h.year_built));
      if (h.lot_acres != null) setLotAcres(String(h.lot_acres));
      setFmlsMeta({
        mls_number: h.mls_number,
        listing_status: h.listing_status ?? null,
        listed_at: h.listed_at ?? null,
        seller_realtor_name: h.seller_realtor_name ?? null,
        seller_realtor_email: h.seller_realtor_email ?? null,
        seller_realtor_firm: h.seller_realtor_firm ?? null,
        year_built: h.year_built ?? null,
        lot_acres: h.lot_acres ?? null,
        annual_taxes: h.annual_taxes ?? null,
        hoa_fee: h.hoa_fee ?? null,
        hoa_frequency: h.hoa_frequency ?? null,
      });
      toast.show(`Filled from FMLS# ${h.mls_number}.`, { variant: 'success' });
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setFmlsBusy(false);
    }
  };

  // -------------------------------------------------------------------------
  // Listing URL → og: tag preview
  // -------------------------------------------------------------------------

  /**
   * Hit /api/url/preview, then auto-fill photoUrl + address if those fields
   * are empty. We deliberately don't overwrite anything the user already typed.
   */
  const fetchListingPreview = async (url: string) => {
    if (!url.trim()) return;
    if (!/^https?:\/\//i.test(url.trim())) return;
    setParsingUrl(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const r = await fetch(`${apiBase}/api/url/preview`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ url: url.trim() }),
      });
      const raw = await r.text();
      let json: any = null;
      try {
        json = raw ? JSON.parse(raw) : null;
      } catch {}
      if (!r.ok) {
        // Best effort - a preview failure never blocks adding the property.
        console.warn('[add-house] preview failed', r.status, json?.error);
        return;
      }

      let pulled = false;
      if (json?.image && !photoUrl) {
        setPhotoUrl(json.image);
        pulled = true;
      }
      if (json?.address && !address.trim()) {
        setAddress(json.address);
        pulled = true;
      }
      if (json?.description && !notes.trim()) {
        setNotes(json.description);
        pulled = true;
      }
      if (pulled) setPulledFromListing(true);
    } catch (e) {
      console.warn('[add-house] preview error', e);
    } finally {
      setParsingUrl(false);
    }
  };

  const handleListingUrlBlur = () => {
    if (listingUrl.trim() && !parsingUrl) {
      void fetchListingPreview(listingUrl);
    }
  };

  // -------------------------------------------------------------------------
  // Save
  // -------------------------------------------------------------------------

  const save = async () => {
    if (!address.trim()) {
      toast.show('Type at least the street address.', { variant: 'error' });
      return;
    }
    if (!searchId || !userProfile?.firm_id || !user?.id) return;

    // "$1,250,000" → 1250000; blank → null.
    const num = (s: string): number | null => {
      const cleaned = s.replace(/[^\d.]/g, '');
      if (!cleaned) return null;
      const n = parseFloat(cleaned);
      return Number.isFinite(n) ? n : null;
    };
    // Raw text for the shared validator ('' clears; bad input is reported).
    const raw = (s: string) => s.replace(/[$,\s%]/g, '');

    // Only the fields this form shows are sent; FMLS facts with no input here
    // ride along from the lookup (same as the web).
    const visible: Record<string, any> = {
      address: address.trim(),
      listing_url: listingUrl.trim() || null,
      photo_url: photoUrl.trim() || null,
      notes: notes.trim() || null,
      square_feet: num(squareFeet),
    };
    if (plan.listPrice) visible.list_price = num(price);
    if (plan.beds) {
      visible.bedrooms = num(bedrooms);
      visible.bathrooms = num(bathrooms);
    }
    const commercialInput: Record<string, any> = { property_type: propertyType || null };
    if (plan.rent) {
      commercialInput.lease_rate = raw(rent);
      commercialInput.lease_rate_basis = rent.trim() ? basis : null;
    }
    if (plan.leaseType) commercialInput.lease_type = leaseType || null;
    if (plan.opex) commercialInput.opex_psf = raw(opex);
    if (plan.units) commercialInput.units = raw(units);
    if (plan.buildingClass) commercialInput.building_class = buildingClass || null;
    if (plan.zoning) commercialInput.zoning = zoning.trim() || null;
    if (plan.industrial) {
      commercialInput.clear_height_ft = raw(clearHeight);
      commercialInput.loading_docks = raw(docks);
    }
    if (plan.parking) commercialInput.parking_spaces = raw(parking);
    if (plan.income) {
      commercialInput.noi = raw(noi);
      commercialInput.cap_rate = raw(capRate);
      commercialInput.occupancy_pct = raw(occupancy);
    }
    if (plan.yearLot) {
      const yb = num(yearBuilt);
      if (yb !== null && (!Number.isInteger(yb) || yb < 1600 || yb > 2100)) {
        toast.show('Year built must be a year like 1998.', { variant: 'error' });
        return;
      }
      visible.year_built = yb;
      visible.lot_acres = num(lotAcres);
    }
    const cleaned = cleanCommercialHouseFields(commercialInput);
    if ('error' in cleaned) {
      toast.show(cleaned.error, { variant: 'error' });
      return;
    }

    setSaving(true);
    try {
      if (editing && editId) {
        // Same fields the web edit writes; FMLS facts and listing status are
        // left as they are.
        const { error: upErr } = await supabase
          .from('houses')
          .update({ ...visible, ...cleaned.fields } as never)
          .eq('id', editId)
          .eq('search_id', searchId);
        if (upErr) throw upErr;
        await logActivity.mutateAsync({
          searchId,
          firmId: userProfile.firm_id,
          actorId: user.id,
          action: 'house_updated',
          target: address.trim(),
        });
        queryClient.invalidateQueries({ queryKey: ['house', editId] });
        queryClient.invalidateQueries({ queryKey: ['houses', searchId] });
        toast.show('Saved.', { variant: 'success' });
        router.back();
        return;
      }
      const { error } = await supabase.from('houses').insert({
        ...(fmlsMeta ?? {}),
        ...visible,
        ...cleaned.fields,
        search_id: searchId,
        firm_id: userProfile.firm_id,
        status: 'interested',
        // FMLS requires displaying when listing content was last updated —
        // the moment we pulled it from the feed.
        fmls_updated_at: fmlsMeta ? new Date().toISOString() : null,
      });
      if (error) throw error;

      await logActivity.mutateAsync({
        searchId,
        firmId: userProfile.firm_id,
        actorId: user.id,
        action: 'added',
        target: address.trim(),
      });
      queryClient.invalidateQueries({ queryKey: ['houses', searchId] });
      queryClient.invalidateQueries({ queryKey: ['search', searchId] });
      toast.show((isListing ? 'Listing' : terms.Property) + ' added.', { variant: 'success' });
      router.back();
    } catch (e: any) {
      toast.show(humanError(e), { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <Tabs.Screen options={{ title }} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        // Account for the navigation header so the sticky footer is pushed
        // above the keyboard instead of hiding under it.
        keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>

          {/* FMLS autofill (adding only - an edit keeps the feed's facts) */}
          {editing ? null : (
          <View style={{ marginBottom: 16 }}>
            <Text style={[styles.label, { color: colors.text }]}>FMLS number</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={fmlsNum}
                onChangeText={setFmlsNum}
                placeholder="7412345"
                placeholderTextColor={colors.textSecondary}
                keyboardType="number-pad"
                autoCorrect={false}
                style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.border }]}
              />
              <Pressable
                onPress={fillFromFmls}
                disabled={fmlsBusy || !fmlsNum.trim()}
                style={[
                  styles.fmlsBtn,
                  { backgroundColor: colors.primary, opacity: fmlsBusy || !fmlsNum.trim() ? 0.5 : 1 },
                ]}
              >
                {fmlsBusy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.fmlsBtnText}>Auto-fill</Text>
                )}
              </Pressable>
            </View>
            <Text style={[styles.helperText, { color: colors.textSecondary, marginTop: 6 }]}>
              {fmlsMeta
                ? `FMLS# ${fmlsMeta.mls_number}${fmlsMeta.listing_status ? ` · ${fmlsMeta.listing_status}` : ''}${fmlsMeta.seller_realtor_name ? ` · Listed by ${fmlsMeta.seller_realtor_name}${fmlsMeta.seller_realtor_firm ? `, ${fmlsMeta.seller_realtor_firm}` : ''}` : ''}`
                : 'Enter the listing number and every field below fills itself'}
            </Text>
          </View>
          )}

          {/* Photo */}
          <View style={{ marginBottom: 16 }}>
            <Text style={[styles.label, { color: colors.text }]}>Photo</Text>
            {photoUrl ? (
              <View>
                <Image
                  source={{ uri: photoUrl }}
                  style={[styles.photoPreview, { borderColor: colors.border }]}
                  resizeMode="cover"
                />
                <View style={{ flexDirection: 'row', marginTop: 8, gap: 8 }}>
                  <Pressable
                    onPress={choosePhoto}
                    disabled={pickingPhoto}
                    style={[styles.photoActionBtn, { borderColor: colors.border }]}
                  >
                    <Text style={[styles.photoActionText, { color: colors.text }]}>
                      {pickingPhoto ? 'Uploading…' : 'Replace'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setPhotoUrl('')}
                    disabled={pickingPhoto}
                    style={[styles.photoActionBtn, { borderColor: colors.border }]}
                  >
                    <Text style={[styles.photoActionText, { color: colors.textSecondary }]}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                onPress={choosePhoto}
                disabled={pickingPhoto}
                style={[styles.photoPickBox, { borderColor: colors.primary }]}
              >
                {pickingPhoto ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Text style={[styles.photoPickText, { color: colors.primary }]}>Tap to add a photo</Text>
                )}
              </Pressable>
            )}
          </View>

          <Field
            label="Address *"
            value={address}
            onChangeText={setAddress}
            placeholder={
              t.commercial && t.lease ? '200 Peachtree St NE, Suite 1400, Atlanta GA' : '142 Seabreeze Lane, Miami FL'
            }
            autoCapitalize="words"
            colors={colors}
          />

          {t.commercial ? (
            <ChipField
              label="Property type"
              value={propertyType}
              options={COMMERCIAL_PROPERTY_TYPES.map((x) => ({ id: x.id, label: x.label }))}
              onChange={setPropertyType}
              allowClear
              colors={colors}
            />
          ) : null}

          <View style={{ marginBottom: 12 }}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.text }]}>Listing URL</Text>
              {parsingUrl ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={[styles.helperText, { color: colors.textSecondary }]}>Reading listing…</Text>
                </View>
              ) : pulledFromListing ? (
                <Text style={[styles.helperText, { color: colors.primary }]}>Pulled from listing</Text>
              ) : null}
            </View>
            <TextInput
              value={listingUrl}
              onChangeText={(s) => {
                setListingUrl(s);
                if (pulledFromListing) setPulledFromListing(false);
              }}
              onBlur={handleListingUrlBlur}
              onSubmitEditing={handleListingUrlBlur}
              placeholder={t.commercial ? 'https://www.loopnet.com/Listing/...' : 'https://www.zillow.com/homedetails/...'}
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              style={inputStyle}
            />
          </View>

          {plan.beds ? (
            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Field label="Beds" value={bedrooms} onChangeText={setBedrooms} placeholder="3" keyboardType="numeric" colors={colors} />
              </View>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Field label="Baths" value={bathrooms} onChangeText={setBathrooms} placeholder="2.5" keyboardType="decimal-pad" colors={colors} />
              </View>
              <View style={{ flex: 1.2 }}>
                <Field label="SqFt" value={squareFeet} onChangeText={setSquareFeet} placeholder="1820" keyboardType="numeric" colors={colors} />
              </View>
            </View>
          ) : (
            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: plan.units ? 8 : 0 }}>
                <Field
                  label={plan.sqftLabel}
                  value={squareFeet}
                  onChangeText={setSquareFeet}
                  placeholder={t.lease ? '4500' : '24000'}
                  keyboardType="numeric"
                  colors={colors}
                />
              </View>
              {plan.units ? (
                <View style={{ flex: 1 }}>
                  <Field label="Units" value={units} onChangeText={setUnits} placeholder="24" keyboardType="numeric" colors={colors} />
                </View>
              ) : null}
            </View>
          )}

          {plan.buildingClass ? (
            <ChipField
              label="Building class"
              value={buildingClass}
              options={[
                { id: 'A', label: 'Class A' },
                { id: 'B', label: 'Class B' },
                { id: 'C', label: 'Class C' },
              ]}
              onChange={setBuildingClass}
              allowClear
              colors={colors}
            />
          ) : null}
          {plan.zoning ? (
            <Field label="Zoning" value={zoning} onChangeText={setZoning} placeholder="C-2, M-1…" autoCapitalize="characters" colors={colors} />
          ) : null}
          {plan.industrial ? (
            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Field label="Clear height (ft)" value={clearHeight} onChangeText={setClearHeight} placeholder="32" keyboardType="decimal-pad" colors={colors} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Loading docks" value={docks} onChangeText={setDocks} placeholder="4" keyboardType="numeric" colors={colors} />
              </View>
            </View>
          ) : null}
          {plan.parking ? (
            <Field label="Parking spaces" value={parking} onChangeText={setParking} placeholder="120" keyboardType="numeric" colors={colors} />
          ) : null}
          {plan.yearLot ? (
            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Field label="Year built" value={yearBuilt} onChangeText={setYearBuilt} placeholder="1998" keyboardType="numeric" colors={colors} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Lot (acres)" value={lotAcres} onChangeText={setLotAcres} placeholder="2.4" keyboardType="decimal-pad" colors={colors} />
              </View>
            </View>
          ) : null}

          {plan.listPrice ? (
            <Field
              label={isListing ? 'List price' : t.commercial ? 'Asking price' : 'Price'}
              value={price}
              onChangeText={setPrice}
              placeholder={t.commercial ? '4250000' : '625000'}
              keyboardType="numeric"
              colors={colors}
            />
          ) : null}
          {plan.income ? (
            <View style={styles.row}>
              <View style={{ flex: 1.3, marginRight: 8 }}>
                <Field label="NOI ($/yr)" value={noi} onChangeText={setNoi} placeholder="412000" keyboardType="numeric" colors={colors} />
              </View>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Field label="Cap rate %" value={capRate} onChangeText={setCapRate} placeholder="6.75" keyboardType="decimal-pad" colors={colors} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Occupancy %" value={occupancy} onChangeText={setOccupancy} placeholder="94" keyboardType="decimal-pad" colors={colors} />
              </View>
            </View>
          ) : null}
          {plan.rent ? (
            <>
              <Field
                label={isListing ? 'Asking rent' : 'Rent'}
                value={rent}
                onChangeText={setRent}
                placeholder={t.commercial ? '28.50' : '2400'}
                keyboardType="decimal-pad"
                colors={colors}
              />
              <ChipField
                label="Quoted"
                value={basis}
                options={RENT_BASES.map((b) => ({ id: b.id, label: b.label }))}
                onChange={(v) => setRentBasis(v || null)}
                colors={colors}
              />
            </>
          ) : null}
          {plan.leaseType ? (
            <ChipField
              label="Lease type"
              value={leaseType}
              options={LEASE_TYPES.map((x) => ({ id: x.id, label: x.short }))}
              onChange={setLeaseType}
              allowClear
              colors={colors}
            />
          ) : null}
          {plan.opex ? (
            <Field label="OpEx / CAM ($/SF/yr)" value={opex} onChangeText={setOpex} placeholder="9.75" keyboardType="decimal-pad" colors={colors} />
          ) : null}

          <View style={{ marginBottom: 12 }}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.text }]}>Notes</Text>
            </View>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder={t.commercial ? 'Highlights, tenancy, terms to flag…' : 'Anything to flag for the client'}
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="sentences"
              multiline
              style={[...inputStyle, { minHeight: 110, textAlignVertical: 'top' as any }]}
            />
          </View>

          <Pressable onPress={() => router.back()} style={styles.cancelBtn}>
            <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Cancel</Text>
          </Pressable>
        </ScrollView>

        {/* Sticky footer - pinned to the bottom of the screen, not the scroll view. */}
        <View style={[styles.footer, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
          <Pressable
            onPress={save}
            disabled={saving}
            style={[styles.saveBtn, { backgroundColor: colors.primary, opacity: saving ? 0.6 : 1 }]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.saveBtnText}>
                {editing
                  ? 'Save changes'
                  : isListing
                    ? 'Save listing'
                    : t.key === 'res_sale'
                      ? 'Save home'
                      : 'Save ' + terms.property}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  autoCapitalize,
  keyboardType,
  multiline,
  colors,
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'url' | 'email-address';
  multiline?: boolean;
  colors: any;
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        autoCapitalize={autoCapitalize ?? 'sentences'}
        keyboardType={keyboardType ?? 'default'}
        multiline={multiline}
        style={[
          styles.input,
          { color: colors.text, borderColor: colors.border },
          multiline && { minHeight: 80, textAlignVertical: 'top' as any },
        ]}
      />
    </View>
  );
}

/** A labelled row of choice chips; tapping the chosen chip again clears it when allowed. */
function ChipField({
  label,
  value,
  options,
  onChange,
  allowClear,
  colors,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (v: string) => void;
  allowClear?: boolean;
  colors: any;
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View style={styles.chips}>
        {options.map((o) => {
          const on = value === o.id;
          return (
            <Pressable
              key={o.id}
              onPress={() => onChange(on && allowClear ? '' : o.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[
                styles.chip,
                {
                  borderColor: on ? colors.primary : colors.border,
                  backgroundColor: on ? colors.primary : colors.surface,
                },
              ]}
            >
              <Text style={{ color: on ? '#FFFFFF' : colors.text, fontSize: 13, fontWeight: '600' }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { padding: 24, paddingBottom: 24 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 24 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  helperText: { fontSize: 12, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  row: { flexDirection: 'row' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  photoPickBox: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingVertical: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoPickText: { fontSize: 15, fontWeight: '600' },
  photoPreview: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: '#00000010',
  },
  photoActionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  photoActionText: { fontSize: 14, fontWeight: '600' },
  fmlsBtn: {
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fmlsBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  saveBtn: { paddingVertical: 14, borderRadius: 8, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  cancelBtn: { padding: 16, alignItems: 'center' },
  cancelBtnText: { fontSize: 14 },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 16,
    borderTopWidth: 1,
  },
});
