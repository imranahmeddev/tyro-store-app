import { router } from 'expo-router';
import { AlertTriangle, ChevronRight } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export function ConflictBanner() {
  const palette = useThemePalette();
  const outboxCounts = useSessionStore((s) => s.outboxCounts);

  if (outboxCounts.conflict === 0 && outboxCounts.failed === 0) {
    return null;
  }

  return (
    <Pressable
      onPress={() => router.push('/sync-inspector')}
      style={[
        styles.banner,
        { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
      ]}
    >
      <View style={styles.left}>
        <AlertTriangle size={18} color={palette.danger} />
        <View style={styles.textWrap}>
          <Text style={[styles.title, { color: palette.danger }]}>
            {outboxCounts.conflict > 0
              ? `${outboxCounts.conflict} Sync Conflict(s) Need Review`
              : `${outboxCounts.failed} Offline Action(s) Failed`}
          </Text>
          <Text style={[styles.sub, { color: palette.text }]}>
            Tap to inspect and resolve without losing local changes.
          </Text>
        </View>
      </View>
      <ChevronRight size={18} color={palette.danger} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: 14,
    marginTop: 8,
    padding: 11,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  sub: {
    fontSize: 12,
  },
});
