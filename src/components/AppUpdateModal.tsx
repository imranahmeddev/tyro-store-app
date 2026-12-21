import { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { Download, Sparkles, X } from 'lucide-react-native';
import {
  checkExpoOtaUpdate,
  checkForGitHubAppUpdate,
  downloadAndInstallApk,
  GitHubReleaseInfo,
  isTrustedGitHubUrl,
} from '../services/appUpdater';

let dismissedVersionThisSession: string | null = null;

export function AppUpdateModal() {
  const [release, setRelease] = useState<GitHubReleaseInfo | null>(null);
  const [visible, setVisible] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const timer = setTimeout(async () => {
      // 1. Check silent OTA first if enabled
      const reloaded = await checkExpoOtaUpdate();
      if (reloaded || !mounted) return;

      // 2. Check GitHub Releases for new APK version
      const info = await checkForGitHubAppUpdate();
      if (!mounted || !info || !info.hasUpdate) return;
      if (dismissedVersionThisSession === info.latestVersion) return;

      setRelease(info);
      setVisible(true);
    }, 2500);

    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, []);

  const handleUpdateLater = () => {
    if (downloading) return;
    if (release) {
      dismissedVersionThisSession = release.latestVersion;
    }
    setVisible(false);
  };

  const handleUpdateNow = async () => {
    if (!release || downloading) return;
    setErrorMsg(null);

    if (!release.apkUrl) {
      if (isTrustedGitHubUrl(release.htmlUrl)) {
        await Linking.openURL(release.htmlUrl);
      } else {
        setErrorMsg('Untrusted release URL blocked.');
      }
      return;
    }

    if (!isTrustedGitHubUrl(release.apkUrl)) {
      setErrorMsg('Untrusted APK download URL blocked.');
      return;
    }

    setDownloading(true);
    setProgress(0);
    try {
      await downloadAndInstallApk(release.apkUrl, (pct) => setProgress(pct));
    } catch (err: any) {
      setErrorMsg('In-app install failed. Please try again or download from GitHub Releases.');
    } finally {
      setDownloading(false);
    }
  };

  if (!visible || !release) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleUpdateLater}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.iconWrap}>
              <Sparkles size={22} color="#0284c7" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>New App Update Available</Text>
              <Text style={styles.subtitle}>
                v{release.currentVersion} → v{release.latestVersion}
              </Text>
            </View>
            {!downloading && (
              <TouchableOpacity onPress={handleUpdateLater} style={styles.closeBtn}>
                <X size={18} color="#64748b" />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView style={styles.notesBox} showsVerticalScrollIndicator={false}>
            <Text style={styles.notesLabel}>What&apos;s New:</Text>
            <Text style={styles.notesText}>{release.releaseNotes}</Text>
          </ScrollView>

          {downloading && (
            <View style={styles.progressWrap}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progress}%` }]} />
              </View>
              <Text style={styles.progressText}>Downloading update... {progress}%</Text>
            </View>
          )}

          {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

          <View style={styles.actions}>
            <TouchableOpacity
              onPress={handleUpdateLater}
              disabled={downloading}
              style={[styles.laterBtn, downloading && { opacity: 0.5 }]}
            >
              <Text style={styles.laterText}>Update Later</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleUpdateNow}
              disabled={downloading}
              style={[styles.nowBtn, downloading && { opacity: 0.8 }]}
            >
              {downloading ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Download size={16} color="#ffffff" />
              )}
              <Text style={styles.nowText}>
                {downloading ? `${progress}%` : 'Update Now'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#e0f2fe',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284c7',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
  },
  notesBox: {
    maxHeight: 150,
    backgroundColor: '#f8fafc',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 14,
  },
  notesLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  notesText: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 19,
  },
  progressWrap: {
    marginBottom: 14,
  },
  progressTrack: {
    height: 8,
    backgroundColor: '#e2e8f0',
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#0284c7',
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0369a1',
    marginTop: 6,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 12,
    color: '#dc2626',
    marginBottom: 10,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  laterBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#ffffff',
  },
  laterText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  nowBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#0284c7',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  nowText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
});
