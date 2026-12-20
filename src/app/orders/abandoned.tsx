import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { ArrowLeft, Phone } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getDatabase } from '@/db/client';
import { queryAbandonedCheckouts } from '@/db/repositories/analyticsRepo';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';
import { AbandonedCheckoutRecord } from '@/types/domain';
import { formatCurrency, formatRelativeTime } from '@/utils/bd-format';

export default function AbandonedCheckoutsScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  const currency = activeProfile?.currencySymbol ?? '৳';

  const [rows, setRows] = useState<AbandonedCheckoutRecord[]>([]);

  useEffect(() => {
    if (!activeTenantId) return;
    let cancelled = false;
    void (async () => {
      const db = await getDatabase();
      const loaded = await queryAbandonedCheckouts(db, activeTenantId);
      if (!cancelled) setRows(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenantId]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.headerBar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <ArrowLeft size={22} color={palette.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]}>
          Abandoned / Incomplete Carts ({rows.length})
        </Text>
      </View>

      <View style={styles.listWrap}>
        <FlashList
          data={rows}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.name, { color: palette.text }]}>
                  {item.customerName || 'Guest Shopper'}
                </Text>
                <Text style={[styles.total, { color: palette.primary }]}>
                  {formatCurrency(item.cartTotal, currency)}
                </Text>
              </View>
              <Text style={[styles.meta, { color: palette.textMuted }]}>
                {item.items.length} item(s) · Last active {formatRelativeTime(item.lastActiveAt)}
              </Text>
              {item.customerPhone ? (
                <Pressable
                  onPress={() => void Linking.openURL(`tel:${item.customerPhone}`)}
                  style={[styles.callBtn, { backgroundColor: palette.primarySoft }]}
                >
                  <Phone size={14} color={palette.primary} />
                  <Text style={[styles.callText, { color: palette.primary }]}>
                    Call {item.customerPhone} to Recover
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyTitle, { color: palette.text }]}>
                No abandoned checkouts cached
              </Text>
              <Text style={[styles.emptySub, { color: palette.textMuted }]}>
                Incomplete checkout sessions captured by your storefront appear here after sync.
              </Text>
            </View>
          }
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  headerTitle: { fontSize: 16, fontWeight: '800' },
  listWrap: { flex: 1 },
  card: {
    marginHorizontal: 14,
    marginVertical: 6,
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 15, fontWeight: '700' },
  total: { fontSize: 15, fontWeight: '800' },
  meta: { fontSize: 12 },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 8,
    gap: 6,
  },
  callText: { fontSize: 13, fontWeight: '700' },
  emptyBox: { padding: 36, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center' },
});
