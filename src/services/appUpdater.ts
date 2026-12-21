import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';

const GITHUB_RELEASES_API = 'https://api.github.com/repos/imranahmeddev/tyro-store-app/releases/latest';
const GITHUB_RELEASES_WEB_JSON = 'https://github.com/imranahmeddev/tyro-store-app/releases/latest';
const GITHUB_RELEASES_BASE = 'https://github.com/imranahmeddev/tyro-store-app/releases';

export function isTrustedGitHubUrl(url: string): boolean {
  return (
    url.startsWith('https://github.com/imranahmeddev/tyro-store-app/') ||
    url.startsWith('https://objects.githubusercontent.com/')
  );
}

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
  const currentVersion = Constants.expoConfig?.version || '2.3.4';

  // 1. Primary: GitHub web JSON endpoint (no 60/hr API rate limit)
  try {
    const webRes = await fetch(GITHUB_RELEASES_WEB_JSON, {
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
    if (webRes.ok) {
      const webJson = await webRes.json();
      if (webJson?.tag_name && /^v?\d+\.\d+\.\d+(-[\w.]+)?$/i.test(String(webJson.tag_name))) {
        const tag = String(webJson.tag_name);
        const latestVersion = tag.replace(/^v/i, '');
        return {
          hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
          currentVersion,
          latestVersion,
          releaseNotes: 'Bug fixes, performance improvements & new features.',
          apkUrl: `${GITHUB_RELEASES_BASE}/download/${tag}/tyro-store-management-app.apk`,
          htmlUrl: `${GITHUB_RELEASES_BASE}/tag/${tag}`,
          publishedAt: null,
        };
      }
    }
  } catch (_) {}

  // 2. Fallback: GitHub REST API
  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) return null;

    const release = await res.json();
    if (!release || !release.tag_name || !/^v?\d+\.\d+\.\d+(-[\w.]+)?$/i.test(String(release.tag_name))) return null;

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
      htmlUrl: release.html_url || `${GITHUB_RELEASES_BASE}/latest`,
      publishedAt: release.published_at || null,
    };
  } catch (err) {
    return null;
  }
}

export async function checkExpoOtaUpdate(): Promise<boolean> {
  return false;
}

export async function downloadAndInstallApk(
  apkUrl: string,
  onProgress: (pct: number) => void
): Promise<void> {
  if (!isTrustedGitHubUrl(apkUrl)) {
    throw new Error('Untrusted APK download URL blocked.');
  }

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
