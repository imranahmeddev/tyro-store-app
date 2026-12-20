import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { Search, ShoppingCart } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ConflictBanner } from '@/components/ConflictBanner';
import { OrderListRow } from '@/components/OrderListRow';
import { StoreHeaderBar } from '@/components/StoreHeaderBar';
import { getDatabase } from '@/db/client';
import {
  getOrderCountsByStatus,
  queryOrdersByStore,
} from '@/db/repositories/ordersRepo';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';
import { OrderRecord } from '@/types/domain';

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'processing', label: 'Processing' },
  { key: 'shipped', label: 'In Courier' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled_returned', label: 'Cancelled' },
];

export default function OrdersScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const syncRevision = useSessionStore((s) => s.syncRevision);
  const isSyncing = useSessionStore((s) => s.isSyncing);
  const triggerSyncNow = useSessionStore((s) => s.triggerSyncNow);

  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  const currencySymbol = activeProfile?.currencySymbol ?? '৳';

  const [statusFilter, setStatusFilter] = useState('all');
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterSection, setFilterSection] = useState<
    null | 'status' | 'dateRange' | 'customer' | 'product' | 'channel'
  >(null);

  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 300);
  const debouncedCustomer = useDebouncedValue(customerFilter, 300);
  const debouncedProduct = useDebouncedValue(productFilter, 300);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (dateRange !== 'all' ? 1 : 0) +
    (customerFilter.trim() ? 1 : 0) +
    (productFilter.trim() ? 1 : 0) +
    (channelFilter !== 'all' ? 1 : 0);

  useEffect(() => {
    if (!activeTenantId) return;
    let cancelled = false;
    void (async () => {
      const db = await getDatabase();
      const [rows, statusCounts] = await Promise.all([
        queryOrdersByStore(db, activeTenantId, {
          status: statusFilter,
          search: debouncedSearch,
          customer: debouncedCustomer,
          product: debouncedProduct,
          channel: channelFilter,
          dateRange,
          fromDate,
          toDate,
          limit: 300,
        }),
        getOrderCountsByStatus(db, activeTenantId),
      ]);
      if (!cancelled) {
        setOrders(rows);
        setCounts(statusCounts);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    activeTenantId,
    statusFilter,
    debouncedSearch,
    debouncedCustomer,
    debouncedProduct,
    channelFilter,
    dateRange,
    fromDate,
    toDate,
    syncRevision,
  ]);

  const handlePressOrder = useCallback((orderId: number) => {
    router.push({ pathname: '/orders/[id]', params: { id: String(orderId) } });
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: OrderRecord }) => (
      <OrderListRow
        order={item}
        currencySymbol={currencySymbol}
        palette={palette}
        onPressOrder={handlePressOrder}
      />
    ),
    [currencySymbol, palette, handlePressOrder]
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: '#0A0A0A' }]} edges={['top']}>
      <StoreHeaderBar title="Orders" />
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
            placeholder="Search order #, phone, tracking..."
            placeholderTextColor={palette.textMuted}
            style={[styles.searchInput, { color: palette.text }]}
          />
        </View>

        <Pressable
          onPress={() => {
            setFilterSection(null);
            setFilterOpen(true);
          }}
          style={[
            styles.abandonedBtn,
            {
              backgroundColor: activeFilterCount > 0 ? palette.primary : palette.surface,
              borderColor: activeFilterCount > 0 ? palette.primary : palette.border,
            },
          ]}
        >
          <Text
            style={[
              styles.abandonedText,
              { color: activeFilterCount > 0 ? palette.primaryText : palette.text },
            ]}
          >
            Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/orders/abandoned')}
          style={[
            styles.abandonedBtn,
            { backgroundColor: palette.warningSoft, borderColor: palette.warning },
          ]}
        >
          <ShoppingCart size={16} color={palette.warning} />
          <Text style={[styles.abandonedText, { color: palette.warning }]}>Abandoned</Text>
        </Pressable>
      </View>

      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContent}
        >
          {STATUS_TABS.map((t) => {
            const active = statusFilter === t.key;
            const badgeCount =
              t.key === 'cancelled_returned'
                ? (counts.cancelled ?? 0) + (counts.returned ?? 0) + (counts.fake ?? 0)
                : counts[t.key] ?? 0;

            return (
              <Pressable
                key={t.key}
                onPress={() => setStatusFilter(t.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.primary : palette.surface,
                    borderColor: active ? palette.primary : palette.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? palette.primaryText : palette.text }]}>
                  {t.label} ({badgeCount})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.listWrap}>
        <FlashList
          data={orders}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          refreshing={isSyncing}
          onRefresh={() => void triggerSyncNow()}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyTitle, { color: palette.text }]}>No matching orders</Text>
              <Text style={[styles.emptySub, { color: palette.textMuted }]}>
                Pull down to run an incremental delta sync from your Laravel Go store.
              </Text>
            </View>
          }
        />
      </View>
      </View>

      {filterOpen ? (
        <View style={[styles.filterOverlay, { backgroundColor: palette.background }]}>
          <View style={[styles.filterTopBar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
            <Pressable
              onPress={() => (filterSection ? setFilterSection(null) : setFilterOpen(false))}
              style={{ padding: 6 }}
            >
              <Text style={{ fontSize: 16, fontWeight: '700', color: palette.text }}>
                {filterSection ? '←' : '✕'}
              </Text>
            </Pressable>
            <Text style={[styles.filterTitle, { color: palette.text }]}>
              {filterSection === 'status'
                ? 'Order Status'
                : filterSection === 'dateRange'
                ? 'Date Range'
                : filterSection === 'customer'
                ? 'Customer'
                : filterSection === 'product'
                ? 'Product'
                : filterSection === 'channel'
                ? 'Sales Channel'
                : 'Filter Orders'}
            </Text>
            <Pressable
              onPress={() => {
                setStatusFilter('all');
                setDateRange('all');
                setFromDate('');
                setToDate('');
                setCustomerFilter('');
                setProductFilter('');
                setChannelFilter('all');
              }}
              style={{ padding: 6 }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: palette.accent }}>Clear</Text>
            </Pressable>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 10 }}>
            {!filterSection ? (
              <View style={[styles.wooGroup, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                {[
                  { key: 'status' as const, label: 'Order Status', value: statusFilter === 'all' ? 'Any' : statusFilter },
                  { key: 'dateRange' as const, label: 'Date Range', value: dateRange === 'all' ? 'Any' : dateRange },
                  { key: 'customer' as const, label: 'Customer', value: customerFilter.trim() || 'Any' },
                  { key: 'product' as const, label: 'Product', value: productFilter.trim() || 'Any' },
                  { key: 'channel' as const, label: 'Sales Channel', value: channelFilter === 'all' ? 'Any' : channelFilter },
                ].map((row, idx) => (
                  <Pressable
                    key={row.key}
                    onPress={() => setFilterSection(row.key)}
                    style={[
                      styles.wooRow,
                      idx > 0 ? { borderTopWidth: 1, borderTopColor: palette.border } : undefined,
                    ]}
                  >
                    <Text style={[styles.wooRowLabel, { color: palette.text }]}>{row.label}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontSize: 13, color: palette.textMuted, textTransform: 'capitalize' }}>
                        {row.value}
                      </Text>
                      <Text style={{ fontSize: 16, color: palette.textMuted }}>›</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {filterSection === 'status' ? (
              <View style={[styles.wooGroup, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                {STATUS_TABS.map((t, idx) => {
                  const active = statusFilter === t.key;
                  return (
                    <Pressable
                      key={t.key}
                      onPress={() => {
                        setStatusFilter(t.key);
                        setFilterSection(null);
                      }}
                      style={[
                        styles.wooRow,
                        idx > 0 ? { borderTopWidth: 1, borderTopColor: palette.border } : undefined,
                      ]}
                    >
                      <Text style={[styles.wooRowLabel, { color: palette.text, fontWeight: active ? '700' : '500' }]}>
                        {t.label}
                      </Text>
                      <Text style={{ fontSize: 15, color: palette.accent }}>{active ? '✓' : ''}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {filterSection === 'dateRange' ? (
              <View style={{ gap: 12 }}>
                <View style={[styles.wooGroup, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  {(
                    [
                      ['all', 'Any Date'],
                      ['today', 'Today'],
                      ['7d', 'Last 7 Days'],
                      ['30d', 'Last 30 Days'],
                      ['custom', 'Custom Range'],
                    ] as const
                  ).map(([k, lbl], idx) => {
                    const active = dateRange === k;
                    return (
                      <Pressable
                        key={k}
                        onPress={() => {
                          setDateRange(k);
                          if (k !== 'custom') setFilterSection(null);
                        }}
                        style={[
                          styles.wooRow,
                          idx > 0 ? { borderTopWidth: 1, borderTopColor: palette.border } : undefined,
                        ]}
                      >
                        <Text style={[styles.wooRowLabel, { color: palette.text, fontWeight: active ? '700' : '500' }]}>
                          {lbl}
                        </Text>
                        <Text style={{ fontSize: 15, color: palette.accent }}>{active ? '✓' : ''}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {dateRange === 'custom' ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput
                      value={fromDate}
                      onChangeText={setFromDate}
                      placeholder="From YYYY-MM-DD"
                      placeholderTextColor={palette.textMuted}
                      style={[styles.filterInput, { flex: 1, color: palette.text, borderColor: palette.border, backgroundColor: palette.surface }]}
                    />
                    <TextInput
                      value={toDate}
                      onChangeText={setToDate}
                      placeholder="To YYYY-MM-DD"
                      placeholderTextColor={palette.textMuted}
                      style={[styles.filterInput, { flex: 1, color: palette.text, borderColor: palette.border, backgroundColor: palette.surface }]}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}

            {filterSection === 'customer' ? (
              <View style={{ gap: 10 }}>
                <TextInput
                  autoFocus
                  value={customerFilter}
                  onChangeText={setCustomerFilter}
                  placeholder="Enter customer name, phone, or email..."
                  placeholderTextColor={palette.textMuted}
                  style={[styles.filterInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface }]}
                />
                <Pressable
                  onPress={() => setFilterSection(null)}
                  style={[styles.applyBtn, { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border }]}
                >
                  <Text style={{ color: palette.text, fontWeight: '700' }}>Done</Text>
                </Pressable>
              </View>
            ) : null}

            {filterSection === 'product' ? (
              <View style={{ gap: 10 }}>
                <TextInput
                  autoFocus
                  value={productFilter}
                  onChangeText={setProductFilter}
                  placeholder="Enter product name (e.g. Panjabi, Saree)..."
                  placeholderTextColor={palette.textMuted}
                  style={[styles.filterInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface }]}
                />
                <Pressable
                  onPress={() => setFilterSection(null)}
                  style={[styles.applyBtn, { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border }]}
                >
                  <Text style={{ color: palette.text, fontWeight: '700' }}>Done</Text>
                </Pressable>
              </View>
            ) : null}

            {filterSection === 'channel' ? (
              <View style={[styles.wooGroup, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                {(
                  [
                    ['all', 'Any Sales Channel'],
                    ['storefront', 'Storefront / Direct'],
                    ['facebook', 'Facebook / Meta'],
                    ['tiktok', 'TikTok'],
                    ['whatsapp', 'WhatsApp'],
                    ['manual', 'Manual / POS / API'],
                  ] as const
                ).map(([k, lbl], idx) => {
                  const active = channelFilter === k;
                  return (
                    <Pressable
                      key={k}
                      onPress={() => {
                        setChannelFilter(k);
                        setFilterSection(null);
                      }}
                      style={[
                        styles.wooRow,
                        idx > 0 ? { borderTopWidth: 1, borderTopColor: palette.border } : undefined,
                      ]}
                    >
                      <Text style={[styles.wooRowLabel, { color: palette.text, fontWeight: active ? '700' : '500' }]}>
                        {lbl}
                      </Text>
                      <Text style={{ fontSize: 15, color: palette.accent }}>{active ? '✓' : ''}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>

          <View style={[styles.filterFooter, { backgroundColor: palette.surface, borderTopColor: palette.border }]}>
            <Pressable
              onPress={() => setFilterOpen(false)}
              style={[styles.applyBtn, { backgroundColor: palette.primary }]}
            >
              <Text style={{ color: palette.primaryText, fontWeight: '700', fontSize: 14 }}>
                Show {orders.length} Orders
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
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
  abandonedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    gap: 5,
  },
  abandonedText: { fontSize: 12, fontWeight: '700' },
  tabsWrap: { paddingVertical: 10 },
  tabsContent: { paddingHorizontal: 14, gap: 8 },
  chip: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  listWrap: { flex: 1 },
  listContent: { paddingBottom: 24 },
  emptyBox: { padding: 36, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center' },
  filterOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
  },
  filterTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  filterTitle: { fontSize: 16, fontWeight: '700' },
  wooGroup: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  wooRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  wooRowLabel: { fontSize: 14, fontWeight: '600' },
  filterInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  filterFooter: {
    padding: 14,
    borderTopWidth: 1,
  },
  applyBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
});
