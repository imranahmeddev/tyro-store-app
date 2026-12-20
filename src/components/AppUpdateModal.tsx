import { ArrowUpCircle, ShieldAlert } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import {
  AppUpdateInfo,
  dismissUpdateVersion,
  getCurrentAppVersion,
  installAppUpdate,
} from '@/services/appUpdateService';

interface AppUpdateModalProps {
  update: AppUpdateInfo | null;
  onClose: () => void;
}

export function AppUpdateModal({ update, onClose }: AppUpdateModalProps) {
  const palette = useThemePalette();
  const [downloading, setDownloading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);

  if (!update) return null;

  const currentVersion = getCurrentAppVersion();
  const sizeMb =
    update.android?.sizeBytes && update.android.sizeBytes > 0
      ? `${(update.android.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
      : null;

  const handleUpdateNow = async () => {
    if (downloading) return;
    setDownloading(true);
    setProgressPct(0);
    try {
      await installAppUpdate(update, (pct) => setProgressPct(pct));
      if (!update.forceUpdate) {
        onClose();
      }
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Unable to install the new version.'
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleUpdateLater = async () => {
    if (update.forceUpdate || downloading) return;
    await dismissUpdateVersion(update.version);
    onClose();
  };

  return (
    <Modal
      visible={Boolean(update)}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!update.forceUpdate && !downloading) {
          void handleUpdateLater();
        }
      }}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.header}>
            <View
              style={[
                styles.iconWrap,
                {
                  backgroundColor: update.forceUpdate ? palette.dangerSoft : palette.accentSoft,
                },
              ]}
            >
              {update.forceUpdate ? (
                <ShieldAlert size={28} color={palette.danger} />
              ) : (
                <ArrowUpCircle size={28} color={palette.accent} />
              )}
            </View>
            <Text style={[styles.title, { color: palette.text }]}>
              {update.forceUpdate ? 'Mandatory App Update' : 'New Version Available'}
            </Text>
            <Text style={[styles.versionBadge, { color: palette.accent }]}>
              v{currentVersion} → v{update.version}
              {sizeMb ? ` · ${sizeMb}` : ''}
            </Text>
          </View>

          <ScrollView style={styles.notesScroll}>
            <Text style={[styles.notesText, { color: palette.textMuted }]}>
              {update.releaseNotes}
            </Text>
          </ScrollView>

          {downloading ? (
            <View style={styles.progressBox}>
              <View style={[styles.progressTrack, { backgroundColor: palette.surfaceElevated }]}>
                <View
                  style={[
                    styles.progressFill,
                    { backgroundColor: palette.accent, width: `${progressPct}%` },
                  ]}
                />
              </View>
              <Text style={[styles.progressText, { color: palette.textMuted }]}>
                Downloading package... {progressPct}%
              </Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            {!update.forceUpdate ? (
              <Pressable
                onPress={() => void handleUpdateLater()}
                disabled={downloading}
                style={[
                  styles.laterBtn,
                  { borderColor: palette.border, backgroundColor: palette.surfaceElevated },
                ]}
              >
                <Text style={[styles.laterText, { color: palette.text }]}>Update Later</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => void handleUpdateNow()}
              disabled={downloading}
              style={[styles.nowBtn, { backgroundColor: palette.accent }]}
            >
              {downloading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.nowText}>Update Now</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  header: { alignItems: 'center', gap: 6 },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  versionBadge: { fontSize: 13, fontWeight: '700' },
  notesScroll: { maxHeight: 150 },
  notesText: { fontSize: 13, lineHeight: 20 },
  progressBox: { gap: 6 },
  progressTrack: { height: 8, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%' },
  progressText: { fontSize: 12, textAlign: 'center', fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 10 },
  laterBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  laterText: { fontSize: 14, fontWeight: '700' },
  nowBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  nowText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
