import { router } from 'expo-router';
import { ArrowLeft, Boxes, FilePlus2, Share2 } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchWmsStocks, generateMobileDraftPO } from '@/api/client';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function MobileWmsScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const profile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;

  const [stocks, setStocks] = useState<any[]>([]);
  const [lowStock, setLowStock] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchWmsStocks(profile);
        if (!cancelled) {
          setStocks(data.stocks || []);
          setLowStock(data.low_stock || []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const handleDraftPO = async () => {
    if (!profile) return;
    const res = await generateMobileDraftPO(profile);
    Alert.alert('Draft POs', `Generated ${res.created_count} draft PO(s) for low-stock SKUs.`);
  };

  const shareLowStock = async () => {
    const lines = lowStock.map((x) => `• ${x.name} (${x.sku || 'N/A'}): ${x.stock} left`).join('\n');
    await Share.share({ message: `Low Stock Reorder Alert:\n${lines || 'All stocked'}` });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><ArrowLeft size={22} color={palette.text} /></Pressable>
        <Text style={[styles.title, { color: palette.text }]}>WMS Multi-Warehouse Stock</Text>
        <Pressable onPress={() => void shareLowStock()}><Share2 size={20} color={palette.accent} /></Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.actions}>
          <Pressable onPress={() => void handleDraftPO()} style={[styles.actionBtn, { backgroundColor: palette.accent }]}>
            <FilePlus2 size={16} color="#FFF" />
            <Text style={styles.actionText}>1-Tap Draft PO ({lowStock.length} Low)</Text>
          </Pressable>
        </View>
        {loading ? <Text style={{ color: palette.textMuted }}>Loading stock...</Text> : stocks.map((s) => (
          <View key={s.id} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={styles.row}>
              <Boxes size={16} color={palette.accent} />
              <Text style={[styles.prodName, { color: palette.text }]}>{s.product_name}</Text>
            </View>
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>{s.warehouse_name} · OnHand {s.on_hand} · Comm {s.committed} · Avail {s.available}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  title: { fontSize: 16, fontWeight: '700' },
  body: { padding: 16, gap: 10 },
  actions: { flexDirection: 'row', gap: 10, marginBottom: 6 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  actionText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  card: { padding: 12, borderRadius: 12, borderWidth: 1, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  prodName: { fontSize: 14, fontWeight: '700' },
});
