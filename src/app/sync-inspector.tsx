import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { ArrowLeft, RefreshCw } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getDatabase } from '@/db/client';
import {
  listOutboxByStore,
  retryOutboxItemManually,
} from '@/db/repositories/outboxRepo';
import {
  resolveConflictAcceptServer,
  resolveConflictKeepMine,
} from '@/db/syncEngine';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';
import { OutboxMutation } from '@/types/domain';
import { formatRelativeTime } from '@/utils/bd-format';

export default function SyncInspectorScreen() {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const syncRevision = useSessionStore((s) => s.syncRevision);
  const isOnline = useSessionStore((s) => s.isOnline);
  const refreshOutboxCounts = useSessionStore((s) => s.refreshOutboxCounts);
  const triggerSyncNow = useSessionStore((s) => s.triggerSyncNow);

  const [items, setItems] = useState<OutboxMutation[]>([]);

  useEffect(() => {
    if (!activeTenantId) return;
    let cancelled = false;
    void (async () => {
      const db = await getDatabase();
      const list = await listOutboxByStore(db, activeTenantId);
      if (!cancelled) setItems(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, syncRevision]);

  const handleRetry = async (item: OutboxMutation) => {
    if (!activeTenantId) return;
    const db = await getDatabase();
    await retryOutboxItemManually(db, activeTenantId, item.id);
    await refreshOutboxCounts();
    if (isOnline) {
      await triggerSyncNow({ replayOnly: true });
    }
  };

  const handleAcceptServer = async (item: OutboxMutation) => {
    if (!activeTenantId) return;
    const db = await getDatabase();
    await resolveConflictAcceptServer(db, activeTenantId, item);
    await refreshOutboxCounts();
    Alert.alert('Reconciled', 'Accepted authoritative server record.');
  };

  const handleKeepMine = async (item: OutboxMutation) => {
    if (!activeTenantId) return;
    const db = await getDatabase();
    await resolveConflictKeepMine(db, activeTenantId, item);
    await refreshOutboxCounts();
    if (isOnline) {
      await triggerSyncNow({ replayOnly: true });
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.headerBar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <ArrowLeft size={22} color={palette.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]}>
          Sync Queue Inspector ({items.length})
        </Text>
        <Pressable onPress={() => void triggerSyncNow({ replayOnly: true })} hitSlop={8}>
          <RefreshCw size={18} color={palette.primary} />
        </Pressable>
      </View>

      <View style={styles.listWrap}>
        <FlashList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: palette.surface,
                  borderColor:
                    item.status === 'conflict'
                      ? palette.danger
                      : item.status === 'failed'
                      ? palette.warning
                      : palette.border,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.entityTitle, { color: palette.text }]}>
                  {item.method} {item.entityType.toUpperCase()} #{item.entityId}
                </Text>
                <Text
                  style={[
                    styles.statusTag,
                    {
                      color:
                        item.status === 'conflict'
                          ? palette.danger
                          : item.status === 'failed'
                          ? palette.warning
                          : palette.info,
                    },
                  ]}
                >
                  {item.status.toUpperCase()}
                </Text>
              </View>

              <Text style={[styles.meta, { color: palette.textMuted }]}>
                Key: {item.idempotencyKey}
              </Text>
              <Text style={[styles.meta, { color: palette.textMuted }]}>
                Queued {formatRelativeTime(item.createdAt)} · Retries: {item.retryCount}
              </Text>
              <Text style={[styles.payload, { color: palette.text }]} numberOfLines={2}>
                {item.payload}
              </Text>

              {item.lastError ? (
                <Text style={[styles.errorMsg, { color: palette.danger }]}>
                  {item.lastError}
                </Text>
              ) : null}

              {item.status === 'conflict' ? (
                <View style={styles.actionRow}>
                  <Pressable
                    onPress={() => void handleAcceptServer(item)}
                    style={[styles.actionBtn, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
                  >
                    <Text style={[styles.actionText, { color: palette.text }]}>Accept Server</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleKeepMine(item)}
                    style={[styles.actionBtn, { backgroundColor: palette.accent, borderColor: palette.accent }]}
                  >
                    <Text style={[styles.actionText, { color: '#FFFFFF' }]}>Keep Mine & Retry</Text>
                  </Pressable>
                </View>
              ) : item.status === 'failed' ? (
                <Pressable
                  onPress={() => void handleRetry(item)}
                  style={[styles.actionBtn, { backgroundColor: palette.primarySoft, borderColor: palette.primary }]}
                >
                  <Text style={[styles.actionText, { color: palette.primary }]}>Retry Manually</Text>
                </Pressable>
              ) : null}
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyTitle, { color: palette.text }]}>
                All mutations synced!
              </Text>
              <Text style={[styles.emptySub, { color: palette.textMuted }]}>
                Offline edits made while disconnected appear here with their UUIDv4 X-Idempotency-Key.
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
  headerTitle: { flex: 1, fontSize: 16, fontWeight: '800' },
  listWrap: { flex: 1 },
  card: {
    marginHorizontal: 14,
    marginVertical: 6,
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    gap: 6,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  entityTitle: { fontSize: 14, fontWeight: '800' },
  statusTag: { fontSize: 11, fontWeight: '800' },
  meta: { fontSize: 11 },
  payload: { fontSize: 12, fontFamily: 'monospace' },
  errorMsg: { fontSize: 12, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  actionText: { fontSize: 12, fontWeight: '700' },
  emptyBox: { padding: 36, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center' },
});
