import { router } from 'expo-router';
import { ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchSupportTickets, resolveSupportTicket } from '@/api/client';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function MobileTicketsScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const profile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  const [tickets, setTickets] = useState<any[]>([]);

  const load = useCallback(async () => {
    if (!profile) return;
    const rows = await fetchSupportTickets(profile);
    setTickets(rows);
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    void fetchSupportTickets(profile)
      .then((rows) => {
        if (!cancelled) setTickets(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const handleResolve = async (id: number) => {
    if (!profile) return;
    await resolveSupportTicket(profile, id, 'Resolved via mobile app');
    void load();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><ArrowLeft size={22} color={palette.text} /></Pressable>
        <Text style={[styles.title, { color: palette.text }]}>Private 1–2★ Review Tickets</Text>
        <View style={{ width: 22 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {tickets.map((t) => (
          <View key={t.id} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={styles.row}>
              <Text style={{ color: '#DC2626', fontWeight: '800' }}>{t.rating}★ · {t.ticket_number}</Text>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>{t.status.toUpperCase()}</Text>
            </View>
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }}>{t.subject}</Text>
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>{t.message}</Text>
            {t.status !== 'resolved' && (
              <Pressable onPress={() => void handleResolve(t.id)} style={[styles.btn, { backgroundColor: '#059669' }]}>
                <CheckCircle2 size={14} color="#FFF" />
                <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '700' }}>Mark Resolved</Text>
              </Pressable>
            )}
          </View>
        ))}
        {tickets.length === 0 && <Text style={{ color: palette.textMuted, textAlign: 'center', marginTop: 20 }}>No negative review tickets.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  title: { fontSize: 16, fontWeight: '700' },
  body: { padding: 16, gap: 10 },
  card: { padding: 14, borderRadius: 12, borderWidth: 1, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, marginTop: 4 },
});
