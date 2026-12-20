import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { ArrowLeft, Camera, Wallet } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchFinancePulse, logMobileExpense } from '@/api/client';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function MobileFinanceScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const profile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;

  const [pulse, setPulse] = useState<any>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [curr, setCurr] = useState<'BDT' | 'USD'>('BDT');
  const [receiptB64, setReceiptB64] = useState<string | undefined>(undefined);

  const load = useCallback(async () => {
    if (!profile) return;
    try {
      const data = await fetchFinancePulse(profile);
      setPulse(data);
    } catch {}
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    void fetchFinancePulse(profile)
      .then((data) => {
        if (!cancelled) setPulse(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const pickReceipt = async () => {
    const res = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.5 });
    if (!res.canceled && res.assets?.[0]?.base64) {
      setReceiptB64(`data:image/jpeg;base64,${res.assets[0].base64}`);
    }
  };

  const submitExpense = async () => {
    if (!profile || !title.trim() || Number(amount) <= 0) return;
    await logMobileExpense(profile, {
      account_id: pulse?.accounts?.[0]?.id,
      category: 'Operations',
      title: title.trim(),
      amount: Number(amount),
      original_currency: curr,
      receipt_b64: receiptB64,
    });
    setTitle('');
    setAmount('');
    setReceiptB64(undefined);
    Alert.alert('Saved', 'Expense logged to Cashbook.');
    void load();
  };

  const m30 = pulse?.month_30 || {};

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><ArrowLeft size={22} color={palette.text} /></Pressable>
        <Text style={[styles.title, { color: palette.text }]}>Finance Pulse & Expense</Text>
        <Wallet size={20} color={palette.accent} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.kpiGrid}>
          {[
            ['30D Net Profit', `৳${m30.true_net_profit ?? 0}`],
            ['Cashbook', `৳${m30.cashbook_balance_bdt ?? 0}`],
            ['Pending COD', `৳${m30.pending_cod_amount ?? 0}`],
            ['Supplier Due', `৳${m30.total_supplier_payable ?? 0}`],
          ].map(([k, v]) => (
            <View key={k} style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>{k}</Text>
              <Text style={[styles.kpiVal, { color: palette.text }]}>{v}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.secTitle, { color: palette.text }]}>Quick Expense Logger</Text>
          <TextInput placeholder="Expense Title (e.g. Packaging Tape)" placeholderTextColor={palette.textMuted} value={title} onChangeText={setTitle} style={[styles.input, { color: palette.text, borderColor: palette.border }]} />
          <View style={styles.row}>
            <TextInput placeholder="Amount" placeholderTextColor={palette.textMuted} keyboardType="numeric" value={amount} onChangeText={setAmount} style={[styles.input, { flex: 1, color: palette.text, borderColor: palette.border }]} />
            <Pressable onPress={() => setCurr(curr === 'BDT' ? 'USD' : 'BDT')} style={[styles.currBtn, { borderColor: palette.border }]}>
              <Text style={{ color: palette.text, fontWeight: '700' }}>{curr}</Text>
            </Pressable>
            <Pressable onPress={() => void pickReceipt()} style={[styles.currBtn, { borderColor: palette.border }]}>
              <Camera size={16} color={palette.accent} />
            </Pressable>
          </View>
          <Pressable onPress={() => void submitExpense()} style={[styles.submitBtn, { backgroundColor: palette.accent }]}>
            <Text style={styles.submitText}>Log Expense</Text>
          </Pressable>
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
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { width: '48%', padding: 12, borderRadius: 12, borderWidth: 1 },
  kpiVal: { fontSize: 16, fontWeight: '800', marginTop: 4 },
  card: { padding: 14, borderRadius: 14, borderWidth: 1, gap: 10 },
  secTitle: { fontSize: 14, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  row: { flexDirection: 'row', gap: 8 },
  currBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
  submitBtn: { borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  submitText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
});
