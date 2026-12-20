import { router } from 'expo-router';
import {
  ArrowUpCircle,
  Bell,
  CheckCircle2,
  Database,
  Fingerprint,
  Lock,
  Plus,
  Store,
  Trash2,
  Volume2,
} from 'lucide-react-native';
import React, { useState } from 'react';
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
import { AppUpdateModal } from '@/components/AppUpdateModal';
import { StoreHeaderBar } from '@/components/StoreHeaderBar';
import { useThemePalette } from '@/hooks/useThemePalette';
import {
  AppUpdateInfo,
  checkForAppUpdate,
  getCurrentAppVersion,
} from '@/services/appUpdateService';
import { playOrderAlertSound } from '@/services/soundService';
import { useSessionStore } from '@/state/sessionStore';
import { formatRelativeTime } from '@/utils/bd-format';

export default function HubScreen() {
  const palette = useThemePalette();
  const profiles = useSessionStore((s) => s.profiles);
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const biometricLockEnabled = useSessionStore((s) => s.biometricLockEnabled);
  const outboxCounts = useSessionStore((s) => s.outboxCounts);
  const lastSyncedAt = useSessionStore((s) => s.lastSyncedAt);
  const notificationPrefs = useSessionStore((s) => s.notificationPrefs);

  const switchStoreAtomically = useSessionStore((s) => s.switchStoreAtomically);
  const removeStore = useSessionStore((s) => s.removeStore);
  const setBiometricLockEnabled = useSessionStore((s) => s.setBiometricLockEnabled);
  const setAppLocked = useSessionStore((s) => s.setAppLocked);
  const updateNotificationPrefs = useSessionStore((s) => s.updateNotificationPrefs);

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [manualUpdateInfo, setManualUpdateInfo] = useState<AppUpdateInfo | null>(null);

  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;

  const activePrefs = activeTenantId
    ? notificationPrefs[activeTenantId] ?? {
        enabled: true,
        newOrderChime: true,
        courierUpdates: true,
        lowStockAlerts: true,
      }
    : null;

  const confirmRemoveStore = (tenantId: string, name: string) => {
    Alert.alert(
      'Disconnect Store',
      `Remove "${name}" credentials from this device?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () => {
            void removeStore(tenantId).then(() => {
              if (useSessionStore.getState().profiles.length === 0) {
                router.replace('/(auth)/connect');
              }
            });
          },
        },
      ]
    );
  };

  const handleManualUpdateCheck = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const info = await checkForAppUpdate({
        activeStoreBaseUrl: activeProfile?.baseUrl,
        ignoreDismissed: true,
      });
      if (info) {
        setManualUpdateInfo(info);
      } else {
        Alert.alert(
          'Up to Date',
          `You are running the latest version (v${getCurrentAppVersion()}).`
        );
      }
    } catch {
      Alert.alert('Update Check Failed', 'Unable to reach update server right now.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: '#0A0A0A' }]} edges={['top']}>
      <StoreHeaderBar title="Store Hub" />
      <View style={[styles.bodyWrap, { backgroundColor: palette.background }]}>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.cardHeader}>
            <View style={styles.rowTitle}>
              <Store size={18} color={palette.primary} />
              <Text style={[styles.cardTitle, { color: palette.text }]}>
                Connected Stores ({profiles.length})
              </Text>
            </View>
            <Pressable
              onPress={() => router.push({ pathname: '/(auth)/connect', params: { mode: 'add' } })}
              style={[styles.addBtn, { backgroundColor: palette.primarySoft }]}
            >
              <Plus size={14} color={palette.primary} />
              <Text style={[styles.addText, { color: palette.primary }]}>Add Store</Text>
            </Pressable>
          </View>

          {profiles.map((p) => {
            const isActive = p.tenantId === activeTenantId;
            return (
              <Pressable
                key={p.tenantId}
                onPress={() => {
                  if (!isActive) void switchStoreAtomically(p.tenantId);
                }}
                style={[
                  styles.storeRow,
                  {
                    borderColor: isActive ? palette.accent : palette.border,
                    backgroundColor: isActive ? palette.accentSoft : palette.surfaceElevated,
                  },
                ]}
              >
                <View style={styles.storeInfo}>
                  <Text style={[styles.storeName, { color: palette.text }]} numberOfLines={1}>
                    {p.storeName}
                  </Text>
                  <Text style={[styles.storeMeta, { color: palette.textMuted }]} numberOfLines={1}>
                    {p.baseUrl} · Role: {p.role}
                  </Text>
                  {p.reauthRequired ? (
                    <Text style={[styles.reauthWarn, { color: palette.danger }]}>
                      Token expired — Reconnect required
                    </Text>
                  ) : null}
                </View>

                <View style={styles.storeActions}>
                  {isActive ? <CheckCircle2 size={18} color={palette.primary} /> : null}
                  <Pressable
                    onPress={() => confirmRemoveStore(p.tenantId, p.storeName)}
                    hitSlop={8}
                  >
                    <Trash2 size={17} color={palette.textMuted} />
                  </Pressable>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => router.push('/sync-inspector')}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View style={styles.cardHeader}>
            <View style={styles.rowTitle}>
              <Database size={18} color={palette.info} />
              <Text style={[styles.cardTitle, { color: palette.text }]}>
                Offline Sync Queue Inspector
              </Text>
            </View>
            <Text style={[styles.linkText, { color: palette.primary }]}>Open →</Text>
          </View>
          <Text style={[styles.metaLine, { color: palette.textMuted }]}>
            Last delta sync: {formatRelativeTime(lastSyncedAt)}
          </Text>
          <View style={styles.queueBadges}>
            <View style={[styles.qBadge, { backgroundColor: palette.infoSoft }]}>
              <Text style={[styles.qText, { color: palette.info }]}>
                Pending: {outboxCounts.pending}
              </Text>
            </View>
            <View style={[styles.qBadge, { backgroundColor: palette.warningSoft }]}>
              <Text style={[styles.qText, { color: palette.warning }]}>
                Failed: {outboxCounts.failed}
              </Text>
            </View>
            <View style={[styles.qBadge, { backgroundColor: palette.dangerSoft }]}>
              <Text style={[styles.qText, { color: palette.danger }]}>
                Conflicts: {outboxCounts.conflict}
              </Text>
            </View>
          </View>
        </Pressable>

        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.rowTitle}>
            <Store size={18} color={palette.primary} />
            <Text style={[styles.cardTitle, { color: palette.text }]}>Enterprise Operations (Modules 6–10)</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {[
              ['Appearance & Theme', '/appearance'],
              ['Developer & Themes HQ', '/developer'],
              ['WMS & Stock', '/wms'],
              ['Finance & Expense', '/finance'],
              ['Cashflow Sim', '/cashflow'],
              ['Review Tickets', '/tickets'],
              ['Barcode Scanner', '/scanner'],
            ].map(([label, path]) => (
              <Pressable
                key={path}
                onPress={() => router.push(path as any)}
                style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: palette.border }}
              >
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.rowTitle}>
            <Fingerprint size={18} color={palette.primary} />
            <Text style={[styles.cardTitle, { color: palette.text }]}>Security & Vault</Text>
          </View>

          <View style={styles.settingRow}>
            <View style={styles.settingLeft}>
              <Text style={[styles.settingLabel, { color: palette.text }]}>
                Biometric App Lock
              </Text>
              <Text style={[styles.settingHint, { color: palette.textMuted }]}>
                Require FaceID / Fingerprint after 30s in background
              </Text>
            </View>
            <Switch
              value={biometricLockEnabled}
              onValueChange={(val) => void setBiometricLockEnabled(val)}
            />
          </View>

          {biometricLockEnabled ? (
            <Pressable
              onPress={() => setAppLocked(true)}
              style={[styles.lockBtn, { borderColor: palette.border }]}
            >
              <Lock size={15} color={palette.text} />
              <Text style={[styles.lockBtnText, { color: palette.text }]}>Lock Vault Now</Text>
            </Pressable>
          ) : null}
        </View>

        {activeTenantId && activePrefs ? (
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={styles.cardHeader}>
              <View style={styles.rowTitle}>
                <Bell size={18} color={palette.primary} />
                <Text style={[styles.cardTitle, { color: palette.text }]}>
                  Store Notification Preferences
                </Text>
              </View>
              <Pressable
                onPress={() => void playOrderAlertSound()}
                style={[styles.addBtn, { backgroundColor: palette.primarySoft }]}
              >
                <Volume2 size={14} color={palette.primary} />
                <Text style={[styles.addText, { color: palette.primary }]}>Test Chime</Text>
              </Pressable>
            </View>

            <View style={styles.settingRow}>
              <Text style={[styles.settingLabel, { color: palette.text }]}>
                Enable Push Notifications
              </Text>
              <Switch
                value={activePrefs.enabled}
                onValueChange={(val) =>
                  void updateNotificationPrefs(activeTenantId, { enabled: val })
                }
              />
            </View>

            <View style={styles.settingRow}>
              <Text style={[styles.settingLabel, { color: palette.text }]}>
                New Order Sound Chime
              </Text>
              <Switch
                value={activePrefs.newOrderChime}
                onValueChange={(val) =>
                  void updateNotificationPrefs(activeTenantId, { newOrderChime: val })
                }
              />
            </View>

            <View style={styles.settingRow}>
              <Text style={[styles.settingLabel, { color: palette.text }]}>
                Courier Webhook Alerts
              </Text>
              <Switch
                value={activePrefs.courierUpdates}
                onValueChange={(val) =>
                  void updateNotificationPrefs(activeTenantId, { courierUpdates: val })
                }
              />
            </View>
          </View>
        ) : null}

        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.cardHeader}>
            <View style={styles.rowTitle}>
              <ArrowUpCircle size={18} color={palette.primary} />
              <Text style={[styles.cardTitle, { color: palette.text }]}>
                App Version & In-App Updates
              </Text>
            </View>
            <Text style={[styles.metaLine, { color: palette.textMuted }]}>
              v{getCurrentAppVersion()}
            </Text>
          </View>
          <Pressable
            onPress={() => void handleManualUpdateCheck()}
            disabled={checkingUpdate}
            style={[styles.lockBtn, { borderColor: palette.primary, backgroundColor: palette.primarySoft }]}
          >
            {checkingUpdate ? (
              <ActivityIndicator size="small" color={palette.primary} />
            ) : (
              <Text style={[styles.lockBtnText, { color: palette.primary }]}>
                Check for New GitHub Release
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>

      <AppUpdateModal update={manualUpdateInfo} onClose={() => setManualUpdateInfo(null)} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  bodyWrap: { flex: 1 },
  scroll: { padding: 14, gap: 14, paddingBottom: 32 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  addText: { fontSize: 12, fontWeight: '700' },
  storeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 10,
  },
  storeInfo: { flex: 1, gap: 2 },
  storeName: { fontSize: 14, fontWeight: '700' },
  storeMeta: { fontSize: 12 },
  reauthWarn: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  storeActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  linkText: { fontSize: 13, fontWeight: '700' },
  metaLine: { fontSize: 12 },
  queueBadges: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  qBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  qText: { fontSize: 12, fontWeight: '700' },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  settingLeft: { flex: 1, gap: 2 },
  settingLabel: { fontSize: 14, fontWeight: '600' },
  settingHint: { fontSize: 12 },
  lockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 6,
  },
  lockBtnText: { fontSize: 13, fontWeight: '700' },
});
