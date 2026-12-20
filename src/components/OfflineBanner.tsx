import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { WifiOff, RefreshCw } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetworkStore } from '../store/networkStore';

export function OfflineBanner() {
  const { isOffline, pendingSyncCount, isSyncing } = useNetworkStore();
  const insets = useSafeAreaInsets();

  if (!isOffline && !isSyncing && pendingSyncCount === 0) {
    return null;
  }

  return (
    <View
      style={[
        styles.banner,
        { paddingTop: Math.max(insets.top, 6) },
        isOffline ? styles.offlineBg : styles.syncBg,
      ]}
    >
      {isOffline ? (
        <>
          <WifiOff size={14} color="#fef3c7" />
          <Text style={styles.text}>
            Offline Mode — Showing last saved data
            {pendingSyncCount > 0 ? ` (${pendingSyncCount} queued)` : ''}
          </Text>
        </>
      ) : isSyncing ? (
        <>
          <ActivityIndicator size="small" color="#ffffff" />
          <Text style={styles.text}>Syncing {pendingSyncCount} offline change(s)...</Text>
        </>
      ) : (
        <>
          <RefreshCw size={14} color="#ffffff" />
          <Text style={styles.text}>{pendingSyncCount} pending change(s) waiting to sync</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingBottom: 7,
    paddingHorizontal: 14,
  },
  offlineBg: {
    backgroundColor: '#92400e',
  },
  syncBg: {
    backgroundColor: '#0369a1',
  },
  text: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
});
