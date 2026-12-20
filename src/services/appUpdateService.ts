import axios from 'axios';
import Constants from 'expo-constants';
import * as IntentLauncher from 'expo-intent-launcher';
import * as SecureStore from 'expo-secure-store';
import { Linking, Platform } from 'react-native';
import { normalizeBaseUrl } from '@/utils/bd-format';

const KEY_DISMISSED_UPDATE = 'tyro_dismissed_update_version_v1';

export interface AppUpdateInfo {
  version: string;
  tagName: string;
  title: string;
  releaseNotes: string;
  forceUpdate: boolean;
  publishedAt: string;
  resolvedBaseUrl: string;
  android: {
    assetId: number;
    fileName: string;
    sizeBytes: number;
    downloadPath: string;
  } | null;
  ios: {
    storeUrl: string;
  } | null;
}

export function getCurrentAppVersion(): string {
  return Constants.expoConfig?.version || '2.0.0';
}

export function compareSemver(remote: string, current: string): number {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);

  const r = clean(remote);
  const c = clean(current);
  const len = Math.max(r.length, c.length, 3);
  for (let i = 0; i < len; i++) {
    const rv = r[i] ?? 0;
    const cv = c[i] ?? 0;
    if (rv > cv) return 1;
    if (rv < cv) return -1;
  }
  return 0;
}

export function resolveUpdateBaseUrls(activeStoreBaseUrl?: string | null): string[] {
  const candidates: string[] = [];
  if (activeStoreBaseUrl) {
    candidates.push(normalizeBaseUrl(activeStoreBaseUrl));
  }
  const envUrl = process.env.EXPO_PUBLIC_UPDATE_BASE_URL;
  if (envUrl) {
    candidates.push(normalizeBaseUrl(envUrl));
  }
  const extraUrl = Constants.expoConfig?.extra?.updateBaseUrl as string | undefined;
  if (extraUrl) {
    candidates.push(normalizeBaseUrl(extraUrl));
  }
  return Array.from(new Set(candidates.filter((u) => /^https?:\/\//i.test(u))));
}

export async function dismissUpdateVersion(version: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_DISMISSED_UPDATE, version);
}

export async function getDismissedUpdateVersion(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_DISMISSED_UPDATE);
}

export async function checkForAppUpdate(options: {
  activeStoreBaseUrl?: string | null;
  ignoreDismissed?: boolean;
}): Promise<AppUpdateInfo | null> {
  const baseUrls = resolveUpdateBaseUrls(options.activeStoreBaseUrl);
  if (baseUrls.length === 0) return null;

  const currentVersion = getCurrentAppVersion();
  const dismissed = options.ignoreDismissed ? null : await getDismissedUpdateVersion();

  for (const baseUrl of baseUrls) {
    try {
      const { data } = await axios.get<{
        version?: string;
        tag_name?: string;
        title?: string;
        release_notes?: string;
        force_update?: boolean;
        published_at?: string;
        android?: {
          asset_id?: number;
          file_name?: string;
          size_bytes?: number;
          download_path?: string;
        };
        ios?: {
          store_url?: string;
        };
      }>(`${baseUrl}/api/v1/mobile/app-update/latest`, {
        timeout: 8000,
        headers: { Accept: 'application/json' },
      });

      const remoteVersion = (data.version || data.tag_name || '').replace(/^v/i, '').trim();
      if (!remoteVersion || compareSemver(remoteVersion, currentVersion) <= 0) {
        return null;
      }

      const rawNotes = data.release_notes || '';
      const forceUpdate =
        Boolean(data.force_update) || /\[FORCE\]/i.test(rawNotes);

      if (!forceUpdate && dismissed === remoteVersion) {
        return null;
      }

      const cleanNotes = rawNotes.replace(/\[FORCE\]/gi, '').trim();

      return {
        version: remoteVersion,
        tagName: data.tag_name || `v${remoteVersion}`,
        title: data.title || `Update v${remoteVersion}`,
        releaseNotes: cleanNotes || 'Performance improvements and bug fixes.',
        forceUpdate,
        publishedAt: data.published_at || '',
        resolvedBaseUrl: baseUrl,
        android: data.android?.download_path
          ? {
              assetId: Number(data.android.asset_id || 0),
              fileName: data.android.file_name || `tyro-store-v${remoteVersion}.apk`,
              sizeBytes: Number(data.android.size_bytes || 0),
              downloadPath: data.android.download_path,
            }
          : null,
        ios: {
          storeUrl:
            data.ios?.store_url ||
            process.env.EXPO_PUBLIC_IOS_STORE_URL ||
            (Constants.expoConfig?.extra?.iosStoreUrl as string) ||
            '',
        },
      };
    } catch {
      // Try next fallback base URL
    }
  }

  return null;
}

export async function installAppUpdate(
  update: AppUpdateInfo,
  onProgress: (percent: number) => void
): Promise<void> {
  if (Platform.OS === 'ios') {
    const storeUrl = update.ios?.storeUrl;
    if (!storeUrl) {
      throw new Error('iOS App Store / TestFlight URL is not configured yet.');
    }
    await Linking.openURL(storeUrl);
    return;
  }

  if (Platform.OS !== 'android' || !update.android?.downloadPath) {
    throw new Error('Android APK download asset was not found in this release.');
  }

  const FileSystem = await import('expo-file-system/legacy');
  const safeName = update.android.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const destUri = `${FileSystem.cacheDirectory ?? ''}${safeName}`;
  const fullDownloadUrl = `${update.resolvedBaseUrl}${update.android.downloadPath}`;

  const downloadResumable = FileSystem.createDownloadResumable(
    fullDownloadUrl,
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
  if (!result?.uri) {
    throw new Error('APK download failed. Please check your network connection.');
  }
  onProgress(100);

  const contentUri = await FileSystem.getContentUriAsync(result.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: 'application/vnd.android.package-archive',
  });
}
