import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { useClientSearches, useHouses } from '@/lib/queries';
import { useUpdateFavoriteHouse } from '@/lib/mutations';
import { formatHouseStatus } from '@/lib/houseStatus';
import { dealTerms, dealType, listingStatusLabel, propertyFacts } from '@/lib/dealKind';
import { SkeletonRow } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { Ionicons } from '@expo/vector-icons';

export default function HousesScreen() {
  const { user, userProfile } = useAuth();
  const { colors } = useTheme();

  const { data: searches, isLoading: searchesLoading, refetch: refetchSearches } = useClientSearches(
    userProfile?.firm_id,
    false,
    user?.id
  );

  const activeSearch = searches?.[0];
  // The deal decides the words: homes, properties, rentals or spaces; a
  // seller / landlord sees their own listing.
  const flavor: any = activeSearch ?? null;
  const t = dealType(flavor);
  const terms = dealTerms(flavor);
  const isSeller = t.side === 'seller';
  const { data: houses, isLoading: housesLoading, refetch: refetchHouses } = useHouses(activeSearch?.id);

  const updateFavorite = useUpdateFavoriteHouse();

  const onRefresh = async () => {
    await Promise.all([refetchSearches(), refetchHouses()]);
  };

  const handleToggleFavorite = (houseId: string, currentFav: boolean) => {
    updateFavorite.mutate({
      houseId,
      isFavorite: !currentFav,
    });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={searchesLoading || housesLoading}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        {searches === undefined || (activeSearch && houses === undefined) ? (
          <View>
            <SkeletonRow withChip />
            <SkeletonRow withChip />
            <SkeletonRow withChip />
            <SkeletonRow withChip />
          </View>
        ) : !activeSearch ? (
          <EmptyState
            icon="home-outline"
            title="No active deal yet"
            body="Once your agent sets up your deal, properties will appear here."
          />
        ) : houses && houses.length > 0 ? (
          <View>
            {houses.map((house) => (
              <TouchableOpacity
                key={house.id}
                onPress={() => router.push(`/(client)/houses/${house.id}` as any)}
                style={[
                  styles.houseCard,
                  { borderBottomColor: colors.border },
                ]}
              >
                <View style={styles.houseContent}>
                  <Text
                    style={[styles.address, { color: colors.text }]}
                    numberOfLines={2}
                  >
                    {house.address}
                  </Text>
                  {(() => {
                    // Price (or rent on a lease) first, then the facts that
                    // matter for this kind of property.
                    const headline = t.lease
                      ? (house as any).lease_rate != null
                        ? propertyFacts(house as any, flavor)[0]
                        : null
                      : house.list_price != null
                        ? propertyFacts(house as any, flavor)[0]
                        : null;
                    const facts = propertyFacts(house as any, flavor, { price: false });
                    return (
                      <>
                        {headline ? (
                          <Text style={[styles.price, { color: colors.primary }]}>{headline}</Text>
                        ) : null}
                        {facts.length > 0 ? (
                          <Text style={[styles.details, { color: colors.textSecondary }]}>{facts.join(' · ')}</Text>
                        ) : null}
                      </>
                    );
                  })()}
                  <Text
                    style={[
                      styles.statusPill,
                      { color: colors.primary, borderColor: colors.primary },
                    ]}
                  >
                    {isSeller
                      ? listingStatusLabel((house as any).listing_status, flavor)
                      : formatHouseStatus(house.status)}
                  </Text>
                </View>
                {/* Favoriting is a buyer action - sellers don't favorite
                    their own listings. */}
                {!isSeller && (
                  <TouchableOpacity
                    onPress={(e) => {
                      e.stopPropagation();
                      handleToggleFavorite(house.id, house.is_favorite);
                    }}
                    style={styles.favoriteButton}
                    hitSlop={8}
                  >
                    <Ionicons
                      name={house.is_favorite ? 'heart' : 'heart-outline'}
                      size={22}
                      color={house.is_favorite ? colors.primary : colors.textSecondary}
                    />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <EmptyState
            icon="home-outline"
            title={isSeller ? 'No listings yet' : 'No ' + terms.properties + ' yet'}
            body={
              isSeller
                ? "Your listing will show up here once it's added - you or your agent can add it from the web portal."
                : 'Your agent will add ' + terms.properties + " to your deal soon. They'll show up here."
            }
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loader: {
    marginTop: 40,
  },
  houseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  houseContent: {
    flex: 1,
  },
  address: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  price: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  details: {
    fontSize: 12,
  },
  statusPill: {
    fontSize: 10,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignSelf: 'flex-start',
    marginTop: 6,
    overflow: 'hidden',
  },
  favoriteButton: {
    padding: 8,
    marginLeft: 8,
  },
  favoriteIcon: {
    fontSize: 20,
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateText: {
    fontSize: 16,
    textAlign: 'center',
  },
});
