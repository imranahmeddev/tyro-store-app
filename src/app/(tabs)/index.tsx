import { router } from 'expo-router';
import {
  Boxes,
  ClipboardList,
  Database,
  PackageCheck,
  RotateCcw,
  ScanBarcode,
  ShoppingBag,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { fetchHQAnomalies, fetchStoreHQPulse, resolveHQAnomaly } from '@/api/client';
import { ConflictBanner } from '@/components/ConflictBanner';
import { StoreHeaderBar } from '@/components/StoreHeaderBar';
import { getDatabase } from '@/db/client';
import { computeStoreAnalytics } from '@/db/repositories/analyticsRepo';
import { PermissionGuard } from '@/hooks/usePermission';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';
import { AnalyticsPeriod, AnalyticsSummary, MobileAnomaly, MobileHQPulse } from '@/types/domain';
import { formatCurrency, formatRelativeTime } from '@/utils/bd-format';

const PERIODS: { key: AnalyticsPeriod; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
  { key: 'custom', label: 'Custom' },
];

export default function AnalyticsDashboardScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const syncRevision = useSessionStore((s) => s.syncRevision);
  const isSyncing = useSessionStore((s) => s.isSyncing);
  const lastSyncedAt = useSessionStore((s) => s.lastSyncedAt);
  const triggerSyncNow = useSessionStore((s) => s.triggerSyncNow);
  const switchStoreAtomically = useSessionStore((s) => s.switchStoreAtomically);

  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  const currency = activeProfile?.currencySymbol ?? '৳';

  const [period, setPeriod] = useState<AnalyticsPeriod>('7d');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [hqPulses, setHqPulses] = useState<MobileHQPulse[]>([]);
  const [hqAnomalies, setHqAnomalies] = useState<MobileAnomaly[]>([]);

  useEffect(() => {
    if (!profiles.length) return;
    let cancelled = false;
    void (async () => {
      const settled = await Promise.allSettled(profiles.map((p) => fetchStoreHQPulse(p)));
      const pulses: MobileHQPulse[] = [];
      settled.forEach((r) => {
        if (r.status === 'fulfilled' && r.value) pulses.push(r.value);
      });
      if (!cancelled) setHqPulses(pulses);
      if (activeProfile) {
        try {
          const anom = await fetchHQAnomalies(activeProfile);
          if (!cancelled) setHqAnomalies(anom.filter((a) => !a.is_resolved).slice(0, 4));
        } catch {
          // keep silent offline
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profiles, activeTenantId, syncRevision, activeProfile]);

  useEffect(() => {
    if (!activeTenantId) return;
    let cancelled = false;
    void (async () => {
      const db = await getDatabase();
      const res = await computeStoreAnalytics(db, activeTenantId, period, {
        fromIso: fromDate ? `${fromDate}T00:00:00.000Z` : undefined,
        toIso: toDate ? `${toDate}T23:59:59.999Z` : undefined,
      });
      if (!cancelled) setSummary(res);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, period, fromDate, toDate, syncRevision]);

  const maxSales = Math.max(1, ...(summary?.dailySeries.map((d) => d.sales) ?? [1]));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: '#0A0A0A' }]} edges={['top']}>
      <StoreHeaderBar title="Home Dashboard" />
      <View style={[styles.bodyWrap, { backgroundColor: palette.background }]}>
        <ConflictBanner />

        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={isSyncing}
              onRefresh={() => void triggerSyncNow()}
              tintColor={palette.accent}
            />
          }
        >
          {/* Swipeable Bento Hero Carousel */}
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12 }}
          >
            <PermissionGuard
              permission="analytics.view"
              fallback={
                <View style={[styles.heroCard, { width: 326, borderRadius: palette.radiusCard ?? 16 }]}>
                  <Text style={styles.heroLabel}>Fulfillment Overview</Text>
                  <Text style={[styles.heroValue, { fontVariant: ['tabular-nums'] }]}>
                    {summary?.totalOrders ?? 0} Orders
                  </Text>
                  <Text style={styles.heroSub}>
                    Pending Courier: {summary?.pendingCourier ?? 0} · Delivered:{' '}
                    {summary?.deliveredOrders ?? 0}
                  </Text>
                </View>
              }
            >
              <View style={[styles.heroCard, { width: 326, borderRadius: palette.radiusCard ?? 16 }]}>
                <View style={styles.heroTopRow}>
                  <Text style={styles.heroLabel}>
                    {period === 'today' ? "Today's Sales" : `Net Sales (${period.toUpperCase()})`}
                  </Text>
                  <View style={[styles.heroDot, { backgroundColor: palette.accent }]} />
                </View>
                <Text style={[styles.heroValue, { fontVariant: ['tabular-nums'] }]}>
                  {formatCurrency(summary?.netSales ?? 0, currency)}
                </Text>
                <Text style={styles.heroSub}>
                  {summary?.totalOrders ?? 0} orders · COD Share {summary?.codSharePercent ?? 0}%
                </Text>
              </View>
            </PermissionGuard>

            <View
              style={[
                styles.heroCard,
                {
                  width: 326,
                  borderRadius: palette.radiusCard ?? 16,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={styles.heroTopRow}>
                <Text style={[styles.heroLabel, { color: palette.textMuted }]}>Courier Pipeline</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: palette.accent }}>LIVE</Text>
              </View>
              <Text style={[styles.heroValue, { color: palette.text, fontVariant: ['tabular-nums'] }]}>
                {summary?.deliveredOrders ?? 0} Delivered
              </Text>
              <Text style={[styles.heroSub, { color: palette.textMuted }]}>
                Pending Courier: {summary?.pendingCourier ?? 0} · Return: {summary?.returnRatePercent ?? 0}%
              </Text>
            </View>
          </ScrollView>

          {/* 4 Quick Action Tiles (48px+ min touch target) */}
          <View style={styles.quickGrid}>
            <Pressable
              onPress={() => router.push('/(tabs)/orders')}
              style={[styles.quickTile, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
            >
              <ClipboardList size={18} color={palette.text} />
              <Text style={[styles.quickLabel, { color: palette.text }]}>Orders</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)/catalog')}
              style={[styles.quickTile, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
            >
              <Boxes size={18} color={palette.text} />
              <Text style={[styles.quickLabel, { color: palette.text }]}>Products</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/scanner')}
              style={[styles.quickTile, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
            >
              <ScanBarcode size={18} color={palette.accent} />
              <Text style={[styles.quickLabel, { color: palette.text }]}>Scan SKU</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/sync-inspector')}
              style={[styles.quickTile, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
            >
              <Database size={18} color={palette.text} />
              <Text style={[styles.quickLabel, { color: palette.text }]}>Sync</Text>
            </Pressable>
          </View>

          <View style={styles.periodRow}>
            {PERIODS.map((p) => {
              const active = period === p.key;
              return (
                <Pressable
                  key={p.key}
                  onPress={() => setPeriod(p.key)}
                  style={[
                    styles.periodChip,
                    {
                      backgroundColor: active ? palette.primary : palette.surface,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.periodText,
                      { color: active ? palette.primaryText : palette.text },
                    ]}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {period === 'custom' ? (
            <View style={styles.customRow}>
              <TextInput
                value={fromDate}
                onChangeText={setFromDate}
                placeholder="From YYYY-MM-DD"
                placeholderTextColor={palette.textMuted}
                style={[styles.dateInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface }]}
              />
              <TextInput
                value={toDate}
                onChangeText={setToDate}
                placeholder="To YYYY-MM-DD"
                placeholderTextColor={palette.textMuted}
                style={[styles.dateInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface }]}
              />
            </View>
          ) : null}

          <View style={styles.kpiGrid}>
            <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
              <View style={styles.kpiTop}>
                <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>Total Orders</Text>
                <ShoppingBag size={16} color={palette.chart1 ?? palette.accent} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <Text style={[styles.kpiValue, { color: palette.text, fontVariant: ['tabular-nums'] }]}>
                  {summary?.totalOrders ?? 0}
                </Text>
                <Svg width={44} height={20}>
                  {[7, 12, 9, 16, 13, 19].map((h, idx) => (
                    <Rect key={idx} x={idx * 7} y={20 - h} width={4} height={h} rx={2} fill={idx === 5 ? (palette.chart1 ?? palette.accent) : palette.border} />
                  ))}
                </Svg>
              </View>
              <Text style={[styles.kpiSub, { color: palette.textMuted }]}>
                Delivered: {summary?.deliveredOrders ?? 0}
              </Text>
            </View>

            <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
              <View style={styles.kpiTop}>
                <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>Pending Courier</Text>
                <PackageCheck size={16} color={palette.chart2 ?? palette.accent} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <Text style={[styles.kpiValue, { color: palette.text, fontVariant: ['tabular-nums'] }]}>
                  {summary?.pendingCourier ?? 0}
                </Text>
                <Svg width={44} height={20}>
                  {[10, 14, 11, 17, 12, 15].map((h, idx) => (
                    <Rect key={idx} x={idx * 7} y={20 - h} width={4} height={h} rx={2} fill={idx === 5 ? (palette.chart2 ?? palette.accent) : palette.border} />
                  ))}
                </Svg>
              </View>
              <Text style={[styles.kpiSub, { color: palette.textMuted }]}>
                New Pending: {summary?.pendingOrders ?? 0}
              </Text>
            </View>

            <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
              <View style={styles.kpiTop}>
                <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>Return Rate</Text>
                <RotateCcw size={16} color={palette.danger} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <Text style={[styles.kpiValue, { color: palette.text, fontVariant: ['tabular-nums'] }]}>
                  {summary?.returnRatePercent ?? 0}%
                </Text>
                <Svg width={44} height={20}>
                  {[14, 12, 15, 10, 9, 8].map((h, idx) => (
                    <Rect key={idx} x={idx * 7} y={20 - h} width={4} height={h} rx={2} fill={idx === 5 ? palette.danger : palette.border} />
                  ))}
                </Svg>
              </View>
              <Text style={[styles.kpiSub, { color: palette.textMuted }]}>
                Cancelled/Ret: {summary?.returnedOrCancelled ?? 0}
              </Text>
            </View>

            <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>COD Ratio</Text>
              <Text style={[styles.kpiValue, { color: palette.text }]}>
                {summary?.codSharePercent ?? 0}%
              </Text>
              <Text style={[styles.kpiSub, { color: palette.textMuted }]}>
                Synced {formatRelativeTime(lastSyncedAt)}
              </Text>
            </View>
          </View>

          <PermissionGuard permission="analytics.view">
            <View style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: palette.text }]}>Sales Overview</Text>
                <Text style={[styles.sectionMeta, { color: palette.textMuted }]}>
                  {period.toUpperCase()}
                </Text>
              </View>

              {summary && summary.dailySeries.length > 0 ? (
                <Svg width="100%" height={150} viewBox="0 0 320 150">
                  {summary.dailySeries.map((pt, idx) => {
                    const barWidth = 28;
                    const gap = 14;
                    const x = 14 + idx * (barWidth + gap);
                    const barH = Math.max(8, Math.round((pt.sales / maxSales) * 95));
                    const y = 115 - barH;
                    const isLast = idx === summary.dailySeries.length - 1;
                    return (
                      <React.Fragment key={pt.label}>
                        <Rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barH}
                          rx={6}
                          fill={isLast ? palette.accent : palette.primary}
                        />
                        <SvgText
                          x={x + barWidth / 2}
                          y={136}
                          fontSize="10"
                          fill={palette.textMuted}
                          textAnchor="middle"
                        >
                          {pt.label}
                        </SvgText>
                      </React.Fragment>
                    );
                  })}
                </Svg>
              ) : (
                <Text style={[styles.emptyHint, { color: palette.textMuted }]}>
                  No orders cached for this period yet. Pull down to sync from Laravel Go.
                </Text>
              )}
            </View>
          </PermissionGuard>

          {/* Combined Multi-Store HQ Pulse + 1-Tap Store Switcher */}
          {hqPulses.length > 0 ? (
            <View style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: palette.text }]}>
                  Multi-Store HQ Pulse ({hqPulses.length})
                </Text>
                <Text style={[styles.sectionMeta, { color: '#10b981' }]}>30D ROLLUP</Text>
              </View>
              <View style={styles.hqGrid}>
                <View style={[styles.hqMetric, { backgroundColor: palette.surfaceElevated }]}>
                  <Text style={[styles.hqMetricLabel, { color: palette.textMuted }]}>Combined Net Profit</Text>
                  <Text style={[styles.hqMetricVal, { color: '#10b981' }]}>
                    {formatCurrency(hqPulses.reduce((s, x) => s + (x.net_profit || 0), 0), currency)}
                  </Text>
                </View>
                <View style={[styles.hqMetric, { backgroundColor: palette.surfaceElevated }]}>
                  <Text style={[styles.hqMetricLabel, { color: palette.textMuted }]}>Pending COD</Text>
                  <Text style={[styles.hqMetricVal, { color: '#f59e0b' }]}>
                    {formatCurrency(hqPulses.reduce((s, x) => s + (x.pending_cod || 0), 0), currency)}
                  </Text>
                </View>
                <View style={[styles.hqMetric, { backgroundColor: palette.surfaceElevated }]}>
                  <Text style={[styles.hqMetricLabel, { color: palette.textMuted }]}>Ad Spend</Text>
                  <Text style={[styles.hqMetricVal, { color: '#3b82f6' }]}>
                    {formatCurrency(hqPulses.reduce((s, x) => s + (x.ad_spend || 0), 0), currency)}
                  </Text>
                </View>
                <View style={[styles.hqMetric, { backgroundColor: palette.surfaceElevated }]}>
                  <Text style={[styles.hqMetricLabel, { color: palette.textMuted }]}>Avg Live RTO</Text>
                  <Text style={[styles.hqMetricVal, { color: '#ef4444' }]}>
                    {(hqPulses.reduce((s, x) => s + (x.live_rto_percent || 0), 0) / hqPulses.length).toFixed(1)}%
                  </Text>
                </View>
              </View>

              {profiles.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.switcherRow}>
                  {profiles.map((p) => {
                    const isAct = p.tenantId === activeTenantId;
                    return (
                      <Pressable
                        key={p.tenantId}
                        onPress={() => void switchStoreAtomically(p.tenantId)}
                        style={[
                          styles.storePill,
                          {
                            backgroundColor: isAct ? palette.accent : palette.surfaceElevated,
                            borderColor: isAct ? palette.accent : palette.border,
                          },
                        ]}
                      >
                        <Text style={[styles.storePillText, { color: isAct ? '#FFFFFF' : palette.text }]}>
                          {p.storeName}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              {hqAnomalies.length > 0 ? (
                <View style={styles.anomWrap}>
                  {hqAnomalies.map((anom) => (
                    <View key={anom.id} style={[styles.anomCard, { borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.anomTitle, { color: '#ef4444' }]}>
                          {anom.severity.toUpperCase()} · {anom.metric} (z={Number(anom.z_score || 0).toFixed(1)})
                        </Text>
                        <Text style={[styles.anomSub, { color: palette.textMuted }]} numberOfLines={2}>
                          {anom.summary}
                        </Text>
                      </View>
                      {activeProfile ? (
                        <Pressable
                          onPress={() => {
                            void resolveHQAnomaly(activeProfile, anom.id).then(() => {
                              setHqAnomalies((prev) => prev.filter((x) => x.id !== anom.id));
                            });
                          }}
                          style={[styles.anomBtn, { borderColor: palette.border }]}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: palette.text }}>Resolve</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Top Products</Text>
            {summary && summary.topSkus.length > 0 ? (
              summary.topSkus.map((sku) => (
                <Pressable
                  key={sku.id}
                  onPress={() =>
                    router.push({ pathname: '/products/[id]', params: { id: String(sku.id) } })
                  }
                  style={[styles.skuRow, { borderTopColor: palette.border }]}
                >
                  <View style={styles.skuLeft}>
                    <Text style={[styles.skuName, { color: palette.text }]} numberOfLines={1}>
                      {sku.name}
                    </Text>
                    <Text style={[styles.skuCode, { color: palette.textMuted }]}>
                      {sku.sku} · Stock: {sku.stock}
                    </Text>
                  </View>
                  <View style={styles.skuRight}>
                    <Text style={[styles.skuUnits, { color: palette.accent }]}>
                      {sku.unitsSold} sold
                    </Text>
                  </View>
                </Pressable>
              ))
            ) : (
              <Text style={[styles.emptyHint, { color: palette.textMuted }]}>
                Product performance appears after initial catalog sync.
              </Text>
            )}
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  bodyWrap: { flex: 1 },
  scroll: { padding: 14, gap: 12, paddingBottom: 30 },
  heroCard: {
    backgroundColor: '#0A0A0A',
    borderRadius: 14,
    padding: 18,
    gap: 4,
    borderWidth: 1,
    borderColor: '#262626',
  },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF4D00' },
  heroLabel: { color: '#D1D5DB', fontSize: 12, fontWeight: '600' },
  heroValue: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  heroSub: { color: '#A3A3A3', fontSize: 12, marginTop: 2 },
  quickGrid: { flexDirection: 'row', gap: 8 },
  quickTile: {
    flex: 1,
    minHeight: 54,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  quickLabel: { fontSize: 11, fontWeight: '700' },
  periodRow: { flexDirection: 'row', gap: 8 },
  periodChip: {
    flex: 1,
    height: 32,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  periodText: { fontSize: 12, fontWeight: '700' },
  customRow: { flexDirection: 'row', gap: 8 },
  dateInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '48.4%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  kpiTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kpiLabel: { fontSize: 12, fontWeight: '600' },
  kpiValue: { fontSize: 20, fontWeight: '800' },
  kpiSub: { fontSize: 11 },
  sectionCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  sectionMeta: { fontSize: 11, fontWeight: '700' },
  emptyHint: { fontSize: 14, paddingVertical: 10 },
  skuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
    minHeight: 48,
  },
  skuLeft: { flex: 1, gap: 2 },
  skuName: { fontSize: 15, fontWeight: '700' },
  skuCode: { fontSize: 12 },
  skuRight: { alignItems: 'flex-end' },
  skuUnits: { fontSize: 13, fontWeight: '700' },
  hqGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hqMetric: { width: '48.6%', borderRadius: 10, padding: 10, gap: 2 },
  hqMetricLabel: { fontSize: 11, fontWeight: '600' },
  hqMetricVal: { fontSize: 16, fontWeight: '800' },
  switcherRow: { gap: 8, paddingTop: 4 },
  storePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  storePillText: { fontSize: 12, fontWeight: '700' },
  anomWrap: { gap: 6, paddingTop: 4 },
  anomCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, borderWidth: 1 },
  anomTitle: { fontSize: 11, fontWeight: '800' },
  anomSub: { fontSize: 11, marginTop: 2 },
  anomBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
});
