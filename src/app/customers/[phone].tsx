import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, MessageCircle, Phone } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchCustomer360 } from '@/api/client';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function Customer360Screen() {
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const storeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;

  const [data, setData] = useState<{ profile: any; orders: any[] } | null>(null);

  useEffect(() => {
    if (!storeProfile || !phone) return;
    let cancelled = false;
    void fetchCustomer360(storeProfile, String(phone))
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [storeProfile, phone]);

  const cp = data?.profile || {};

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><ArrowLeft size={22} color={palette.text} /></Pressable>
        <Text style={[styles.title, { color: palette.text }]}>360° Customer Profile</Text>
        <View style={{ width: 22 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.name, { color: palette.text }]}>{cp.name || phone}</Text>
          <Text style={{ color: palette.textMuted, fontSize: 12 }}>{cp.phone} · Segment: {cp.rfm_segment || 'New'}</Text>
          <Text style={{ color: palette.text, fontWeight: '700', marginTop: 4 }}>
            LTV: ৳{cp.ltv || 0} · AOV: ৳{cp.aov || 0} · Deliv/RTO: {cp.delivered_count || 0}/{cp.rto_count || 0} · Trust: {cp.trust_score || 80}
          </Text>
          <View style={styles.actions}>
            <Pressable onPress={() => void Linking.openURL(`tel:${phone}`)} style={[styles.btn, { backgroundColor: '#2563EB' }]}>
              <Phone size={14} color="#FFF" /><Text style={styles.btnText}>Call</Text>
            </Pressable>
            <Pressable onPress={() => void Linking.openURL(`https://wa.me/88${String(phone).replace(/^0/, '0')}`)} style={[styles.btn, { backgroundColor: '#16A34A' }]}>
              <MessageCircle size={14} color="#FFF" /><Text style={styles.btnText}>WhatsApp</Text>
            </Pressable>
          </View>
        </View>
        {(data?.orders || []).map((o) => (
          <View key={o.id} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontWeight: '700' }}>#{o.order_number} · ৳{o.total}</Text>
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>Status: {o.status}</Text>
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
  body: { padding: 16, gap: 12 },
  card: { padding: 14, borderRadius: 12, borderWidth: 1, gap: 4 },
  name: { fontSize: 16, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  btnText: { color: '#FFF', fontWeight: '700', fontSize: 12 },
});
