import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Updates from 'expo-updates';
import { Linking, Platform } from 'react-native';

const GITHUB_RELEASES_API = 'https://api.github.com/repos/imranahmeddev/tyro-store-app/releases/latest';

export interface GitHubReleaseInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes: string;
  apkUrl: string | null;
  htmlUrl: string;
  publishedAt: string | null;
}

export function compareSemver(a: string, b: string): number {
  const clean = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export async function checkForGitHubAppUpdate(): Promise<GitHubReleaseInfo | null> {
  try {
    const currentVersion = Constants.expoConfig?.version || '1.2.1';
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) return null;

    const release = await res.json();
    if (!release || !release.tag_name) return null;

    const latestVersion = String(release.tag_name).replace(/^v/i, '');
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

    const apkAsset = Array.isArray(release.assets)
      ? release.assets.find((a: any) => String(a.name || '').toLowerCase().endsWith('.apk'))
      : null;

    return {
      hasUpdate,
      currentVersion,
      latestVersion,
      releaseNotes: String(release.body || 'Bug fixes, performance improvements & new features.'),
      apkUrl: apkAsset?.browser_download_url || null,
      htmlUrl: release.html_url || 'https://github.com/imranahmeddev/tyro-store-app/releases/latest',
      publishedAt: release.published_at || null,
    };
  } catch (err) {
    return null;
  }
}

export async function checkExpoOtaUpdate(): Promise<boolean> {
  try {
    if (__DEV__ || !Updates.isEnabled) return false;
    const check = await Updates.checkForUpdateAsync();
    if (check.isAvailable) {
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
      return true;
    }
  } catch (_) {}
  return false;
}

export async function downloadAndInstallApk(
  apkUrl: string,
  onProgress: (pct: number) => void
): Promise<void> {
  if (Platform.OS !== 'android') {
    await Linking.openURL(apkUrl);
    return;
  }

  const destUri = `${FileSystem.documentDirectory}tyro-store-update.apk`;
  try {
    const info = await FileSystem.getInfoAsync(destUri);
    if (info.exists) {
      await FileSystem.deleteAsync(destUri, { idempotent: true });
    }
  } catch (_) {}

  const downloadResumable = FileSystem.createDownloadResumable(
    apkUrl,
    destUri,
    {},
    (progress) => {
      if (progress.totalBytesExpectedToWrite > 0) {
        const pct = Math.min(
          100,
          Math.round((progress.totalBytesWritten / progress.totalBytesExpectedToWrite) * 100)
        );
        onProgress(pct);
      }
    }
  );

  const result = await downloadResumable.downloadAsync();
  if (!result || !result.uri) {
    throw new Error('APK download failed.');
  }

  onProgress(100);
  const contentUri = await FileSystem.getContentUriAsync(result.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.INSTALL_PACKAGE', {
    data: contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: 'application/vnd.android.package-archive',
  });
}
