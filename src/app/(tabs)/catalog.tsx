import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { ScanBarcode, Search } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ConflictBanner } from '@/components/ConflictBanner';
import { ProductListRow } from '@/components/ProductListRow';
import { StoreHeaderBar } from '@/components/StoreHeaderBar';
import { getDatabase } from '@/db/client';
import { queryProductsByStore } from '@/db/repositories/productsRepo';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';
import { ProductRecord } from '@/types/domain';

type CatalogFilter = 'all' | 'low_stock' | 'inactive';

export default function CatalogScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const syncRevision = useSessionStore((s) => s.syncRevision);
  const isSyncing = useSessionStore((s) => s.isSyncing);
  const triggerSyncNow = useSessionStore((s) => s.triggerSyncNow);

  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  const currencySymbol = activeProfile?.currencySymbol ?? '৳';

  const [filter, setFilter] = useState<CatalogFilter>('all');
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 300);
  const [products, setProducts] = useState<ProductRecord[]>([]);

  useEffect(() => {
    if (!activeTenantId) return;
    let cancelled = false;
    void (async () => {
      const db = await getDatabase();
      const rows = await queryProductsByStore(db, activeTenantId, {
        filter,
        search: debouncedSearch,
        limit: 350,
      });
      if (!cancelled) setProducts(rows);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, filter, debouncedSearch, syncRevision]);

  const handlePressProduct = useCallback((productId: number) => {
    router.push({ pathname: '/products/[id]', params: { id: String(productId) } });
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: ProductRecord }) => (
      <ProductListRow
        product={item}
        currencySymbol={currencySymbol}
        palette={palette}
        onPressProduct={handlePressProduct}
      />
    ),
    [currencySymbol, palette, handlePressProduct]
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: '#0A0A0A' }]} edges={['top']}>
      <StoreHeaderBar title="Products" />
      <View style={[styles.bodyWrap, { backgroundColor: palette.background }]}>
        <ConflictBanner />

      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Search size={17} color={palette.textMuted} />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search product name or SKU..."
            placeholderTextColor={palette.textMuted}
            style={[styles.searchInput, { color: palette.text }]}
          />
        </View>

        <Pressable
          onPress={() => router.push('/scanner')}
          style={[styles.scanBtn, { backgroundColor: palette.accent }]}
          accessibilityLabel="Scan Barcode or SKU"
        >
          <ScanBarcode size={18} color="#FFFFFF" />
          <Text style={styles.scanText}>Scan</Text>
        </Pressable>
      </View>

      <View style={styles.filterRow}>
        {(
          [
            { key: 'all', label: 'All Products' },
            { key: 'low_stock', label: 'Low Stock (≤5)' },
            { key: 'inactive', label: 'Draft / Inactive' },
          ] as { key: CatalogFilter; label: string }[]
        ).map((f) => {
          const active = filter === f.key;
          return (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.primary : palette.surface,
                  borderColor: active ? palette.primary : palette.border,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? palette.primaryText : palette.text }]}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.listWrap}>
        <FlashList
          data={products}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          refreshing={isSyncing}
          onRefresh={() => void triggerSyncNow()}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyTitle, { color: palette.text }]}>Catalog empty</Text>
              <Text style={[styles.emptySub, { color: palette.textMuted }]}>
                Pull down to sync products or scan an existing SKU barcode.
              </Text>
            </View>
          }
        />
      </View>

      {/* PART 03 56px FAB for Barcode/SKU Scan */}
      <Pressable
        onPress={() => router.push('/scanner')}
        style={styles.fab}
        accessibilityLabel="Scan Barcode or SKU"
      >
        <ScanBarcode size={24} color="#FFFFFF" />
      </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  bodyWrap: { flex: 1 },
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 8,
    alignItems: 'center',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 42,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
  },
  scanText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  chip: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FF4D00',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  listWrap: { flex: 1 },
  listContent: { paddingBottom: 24 },
  emptyBox: { padding: 36, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center' },
});
