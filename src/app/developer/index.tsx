import { router } from 'expo-router';
import { ArrowLeft, Bot, Key, Layers, RefreshCw, RotateCcw, ShieldAlert, Webhook } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  fetchDeveloperOverview,
  replayMobileWebhook,
  revokeMobileAPIKey,
  rollbackMobileTheme,
  updateMobileMCPToggles,
} from '@/api/client';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function DeveloperControlScreen() {
  const palette = useThemePalette();
  const activeProfile = useSessionStore((s) => s.getActiveProfile());
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  const load = useCallback(async () => {
    if (!activeProfile) return;
    setLoading(true);
    try {
      const res = await fetchDeveloperOverview(activeProfile);
      setData(res);
    } catch (e: any) {
      Alert.alert('Developer HQ', e?.message || 'Unable to load developer overview');
    } finally {
      setLoading(false);
    }
  }, [activeProfile]);

  useEffect(() => {
    if (!activeProfile) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetchDeveloperOverview(activeProfile);
        if (!cancelled) setData(res);
      } catch (e: any) {
        if (!cancelled) {
          Alert.alert('Developer HQ', e?.message || 'Unable to load developer overview');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeProfile]);

  const activeTheme = (data?.themes || []).find((t: any) => t.status === 'active') || (data?.themes || [])[0];
  const recentVersions = (data?.recent_versions || []).slice(0, 3);
  const mcpToggles = data?.mcp_toggles || {};

  const confirmRollback = (versionId: number, versionNum: number) => {
    if (!activeProfile || !activeTheme) return;
    Alert.alert(
      'Emergency Theme Rollback',
      `Restore "${activeTheme.name}" to v${versionNum} immediately?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Rollback Now',
          style: 'destructive',
          onPress: () => {
            void rollbackMobileTheme(activeProfile, activeTheme.id, versionId).then(() => load());
          },
        },
      ]
    );
  };

  const confirmRevokeKey = (keyId: number, name: string) => {
    if (!activeProfile) return;
    Alert.alert('Security Kill-Switch', `Revoke API key "${name}" immediately?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Revoke Key',
        style: 'destructive',
        onPress: () => {
          void revokeMobileAPIKey(activeProfile, keyId).then(() => load());
        },
      },
    ]);
  };

  const handleToggleMCP = async (key: string, val: boolean) => {
    if (!activeProfile) return;
    const next = { ...mcpToggles, [key]: val };
    setData((prev: any) => ({ ...prev, mcp_toggles: next }));
    await updateMobileMCPToggles(activeProfile, next);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={20} color={palette.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]}>Developer & Theme HQ</Text>
        <Pressable onPress={() => void load()} style={styles.backBtn}>
          <RefreshCw size={18} color={palette.accent} />
        </Pressable>
      </View>

      {loading && !data ? (
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {/* Active Theme & Emergency Rollback */}
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
            <View style={styles.rowTitle}>
              <Layers size={17} color={palette.accent} />
              <Text style={[styles.cardTitle, { color: palette.text }]}>Active Theme & Emergency Rollback</Text>
            </View>
            <Text style={[styles.sub, { color: palette.textMuted }]}>
              {activeTheme ? `${activeTheme.name} (v${activeTheme.version})` : 'No active theme'}
            </Text>
            {recentVersions.map((v: any) => (
              <View key={v.id} style={[styles.itemRow, { borderTopColor: palette.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemLabel, { color: palette.text }]}>v{v.version_number}</Text>
                  <Text style={[styles.itemSub, { color: palette.textMuted }]} numberOfLines={1}>
                    {v.change_note || 'Snapshot'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => confirmRollback(v.id, v.version_number)}
                  style={[styles.actionPill, { backgroundColor: palette.dangerSoft }]}
                >
                  <RotateCcw size={13} color={palette.danger} />
                  <Text style={[styles.actionText, { color: palette.danger }]}>Rollback</Text>
                </Pressable>
              </View>
            ))}
          </View>

          {/* MCP Quick-Switch & API Keys */}
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
            <View style={styles.rowTitle}>
              <Bot size={17} color={palette.accent} />
              <Text style={[styles.cardTitle, { color: palette.text }]}>MCP Quick-Switch</Text>
            </View>
            {[
              ['public_shop', 'Public Shop-by-AI MCP'],
              ['theme', 'Theme MCP Scope'],
              ['ops', 'Ops & SEO MCP Scope'],
            ].map(([k, lbl]) => (
              <View key={k} style={[styles.itemRow, { borderTopColor: palette.border }]}>
                <Text style={[styles.itemLabel, { color: palette.text }]}>{lbl}</Text>
                <Switch
                  value={Boolean(mcpToggles[k])}
                  onValueChange={(val) => void handleToggleMCP(k, val)}
                />
              </View>
            ))}
          </View>

          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
            <View style={styles.rowTitle}>
              <Key size={17} color={palette.accent} />
              <Text style={[styles.cardTitle, { color: palette.text }]}>
                Active API Keys ({data?.active_keys_count ?? 0})
              </Text>
            </View>
            {(data?.api_keys || []).map((k: any) => (
              <View key={k.id} style={[styles.itemRow, { borderTopColor: palette.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemLabel, { color: palette.text }]}>{k.name}</Text>
                  <Text style={[styles.itemSub, { color: palette.textMuted }]}>{k.key_prefix}…</Text>
                </View>
                <Pressable
                  onPress={() => confirmRevokeKey(k.id, k.name)}
                  style={[styles.actionPill, { backgroundColor: palette.dangerSoft }]}
                >
                  <ShieldAlert size={13} color={palette.danger} />
                  <Text style={[styles.actionText, { color: palette.danger }]}>Revoke</Text>
                </Pressable>
              </View>
            ))}
          </View>

          {/* Webhook Health & Replay */}
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
            <View style={styles.rowTitle}>
              <Webhook size={17} color={palette.accent} />
              <Text style={[styles.cardTitle, { color: palette.text }]}>Failed / Dead-Letter Webhooks</Text>
            </View>
            {(data?.failed_deliveries || []).length === 0 ? (
              <Text style={[styles.sub, { color: palette.textMuted }]}>All webhook deliveries healthy.</Text>
            ) : (
              (data?.failed_deliveries || []).map((d: any) => (
                <View key={d.id} style={[styles.itemRow, { borderTopColor: palette.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemLabel, { color: palette.text }]}>{d.event_name}</Text>
                    <Text style={[styles.itemSub, { color: palette.textMuted }]}>
                      {d.status} · HTTP {d.response_status}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void replayMobileWebhook(activeProfile!, d.id).then(() => load())}
                    style={[styles.actionPill, { backgroundColor: palette.primarySoft }]}
                  >
                    <RefreshCw size={13} color={palette.primary} />
                    <Text style={[styles.actionText, { color: palette.primary }]}>Replay</Text>
                  </Pressable>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { padding: 16, borderWidth: 1 },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 12, marginBottom: 8 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  itemLabel: { fontSize: 13, fontWeight: '600' },
  itemSub: { fontSize: 11, marginTop: 2 },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  actionText: { fontSize: 12, fontWeight: '700' },
});
