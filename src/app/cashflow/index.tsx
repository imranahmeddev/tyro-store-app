import { router } from 'expo-router';
import { ArrowLeft, TrendingUp } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchCashflowBaseline } from '@/api/client';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function MobileCashflowSimulatorScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const profile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;

  const [base, setBase] = useState<any>(null);
  const [dailySpend, setDailySpend] = useState(5000);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    void fetchCashflowBaseline(profile)
      .then((d) => {
        if (cancelled) return;
        setBase(d);
        if (d?.daily_ad_spend > 0) setDailySpend(Math.round(d.daily_ad_spend));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const mer = base?.mer || 4.0;
  const cogsRatio = base?.cogs_ratio || 0.5;
  const cashbook = base?.cashbook_balance_bdt || 0;
  const pendingCod = base?.pending_cod_amount || 0;
  const projMonthlyRev = dailySpend * 30 * mer;
  const projNetProfit = projMonthlyRev * (1 - cogsRatio) - dailySpend * 30;
  const workingCapitalReq = Math.max(0, dailySpend * 7 - cashbook - pendingCod * 0.5);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><ArrowLeft size={22} color={palette.text} /></Pressable>
        <Text style={[styles.title, { color: palette.text }]}>Mobile Cashflow Simulator</Text>
        <TrendingUp size={20} color={palette.accent} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.label, { color: palette.text }]}>Daily Ad Spend: ৳{dailySpend}</Text>
          <View style={styles.btnRow}>
            {[-2000, -500, 500, 2000].map((d) => (
              <Pressable key={d} onPress={() => setDailySpend((v) => Math.max(500, v + d))} style={[styles.stepBtn, { borderColor: palette.border }]}>
                <Text style={{ color: palette.text, fontWeight: '700' }}>{d > 0 ? `+${d}` : d}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.textMuted, fontSize: 12 }}>Live Cashbook: ৳{cashbook} · Pending COD: ৳{pendingCod}</Text>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14, marginTop: 4 }}>30D Projected Rev (MER {mer}x): ৳{Math.round(projMonthlyRev)}</Text>
          <Text style={{ color: '#16A34A', fontWeight: '800', fontSize: 15 }}>30D Projected Net Profit: ৳{Math.round(projNetProfit)}</Text>
          <Text style={{ color: '#D97706', fontWeight: '700', fontSize: 13 }}>7D Working Capital Gap: ৳{Math.round(workingCapitalReq)}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  title: { fontSize: 16, fontWeight: '700' },
  body: { padding: 16, gap: 14 },
  card: { padding: 14, borderRadius: 12, borderWidth: 1, gap: 8 },
  label: { fontSize: 15, fontWeight: '800' },
  btnRow: { flexDirection: 'row', gap: 8 },
  stepBtn: { flex: 1, paddingVertical: 8, borderWidth: 1, borderRadius: 8, alignItems: 'center' },
});
