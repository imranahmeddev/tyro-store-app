import { router } from 'expo-router';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  RefreshCw,
  WifiOff,
} from 'lucide-react-native';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { TyroOrbitMark } from '@/components/TyroBrandMark';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

interface StoreHeaderBarProps {
  title: string;
}

/**
 * PART 03 Native App Top Bar:
 * #0A0A0A bar with TYRO Orbit Mark, store switcher, notification/sync indicator, and #FF4D00 initials badge.
 */
export function StoreHeaderBar({ title }: StoreHeaderBarProps) {
  const palette = useThemePalette();
  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const isOnline = useSessionStore((s) => s.isOnline);
  const isSyncing = useSessionStore((s) => s.isSyncing);
  const outboxCounts = useSessionStore((s) => s.outboxCounts);
  const triggerSyncNow = useSessionStore((s) => s.triggerSyncNow);

  const active = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  const initials = (active?.storeName || 'TY')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2) || 'TY';

  return (
    <View style={styles.container}>
      <View style={styles.brandAndTitle}>
        <TyroOrbitMark
          size={28}
          planetColor="#FFFFFF"
          orbitColor="#FFFFFF"
          dotColor="#FF4D00"
          ringColor="#0A0A0A"
          strokeWidth={5}
        />
        <View style={styles.left}>
          <Text style={styles.screenTitle} numberOfLines={1}>
            {title}
          </Text>
          <Pressable
            onPress={() => router.push('/(tabs)/hub')}
            style={styles.storePill}
            hitSlop={6}
          >
            <View style={[styles.liveDot, { backgroundColor: palette.accent }]} />
            <Text style={styles.storeName} numberOfLines={1}>
              {active?.storeName ?? 'No Store'} · {active?.role ?? 'Staff'}
            </Text>
            <ChevronDown size={13} color="#D1D5DB" />
          </Pressable>
        </View>
      </View>

      <View style={styles.right}>
        {!isOnline ? (
          <View style={styles.offlineBadge}>
            <WifiOff size={12} color="#FBBF24" />
            <Text style={styles.offlineText}>Offline</Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => router.push('/sync-inspector')}
          style={styles.iconButton}
          accessibilityLabel="Sync and notification queue"
        >
          {outboxCounts.conflict > 0 || outboxCounts.failed > 0 ? (
            <AlertTriangle size={16} color="#FF4D00" />
          ) : (
            <Bell size={16} color="#FFFFFF" />
          )}
          {outboxCounts.total > 0 ? (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>{outboxCounts.total}</Text>
            </View>
          ) : null}
        </Pressable>

        <Pressable
          onPress={() => void triggerSyncNow()}
          disabled={isSyncing || !isOnline}
          style={styles.iconButton}
          accessibilityLabel="Sync now"
        >
          {isSyncing ? (
            <ActivityIndicator size="small" color="#FF4D00" />
          ) : (
            <RefreshCw size={15} color={isOnline ? '#FFFFFF' : '#6B7280'} />
          )}
        </Pressable>

        <Pressable
          onPress={() => router.push('/(tabs)/hub')}
          style={[styles.avatar, { backgroundColor: palette.accent }]}
          accessibilityLabel="Store Hub"
        >
          <Text style={styles.avatarText}>{initials}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#0A0A0A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#262626',
    gap: 8,
  },
  brandAndTitle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  left: {
    flex: 1,
    gap: 2,
  },
  screenTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  storePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    maxWidth: '95%',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  storeName: {
    color: '#D1D5DB',
    fontSize: 12,
    fontWeight: '600',
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#451A03',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 4,
  },
  offlineText: {
    color: '#FBBF24',
    fontSize: 11,
    fontWeight: '700',
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#262626',
    backgroundColor: '#171717',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FF4D00',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
