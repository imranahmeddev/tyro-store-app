const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Configures Android release APK/AAB signing using environment variables
 * (ideal for GitHub Actions CI without committing keystores or secrets),
 * and optionally overrides Android versionCode / versionName at prebuild time.
 */
module.exports = function withAndroidReleaseSigning(config) {
  const nextConfig = { ...config };

  const envVersionName = process.env.ANDROID_VERSION_NAME?.trim();
  if (envVersionName) {
    nextConfig.version = envVersionName.replace(/^v/i, '');
  }

  const envVersionCode = process.env.ANDROID_VERSION_CODE?.trim();
  if (envVersionCode) {
    const parsedCode = Number.parseInt(envVersionCode, 10);
    if (Number.isFinite(parsedCode) && parsedCode > 0) {
      nextConfig.android = {
        ...nextConfig.android,
        versionCode: parsedCode,
      };
    }
  }

  return withAppBuildGradle(nextConfig, (modConfig) => {
    if (modConfig.modResults.language !== 'groovy') {
      return modConfig;
    }

    let contents = modConfig.modResults.contents;

    if (!contents.includes('System.getenv("ANDROID_KEYSTORE_PATH")')) {
      const releaseSigningConfig = `        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }`;

      contents = contents.replace(
        /(signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\n\s*\})/,
        `$1\n${releaseSigningConfig}`,
      );

      contents = contents.replace(
        /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
        '$1signingConfig (System.getenv("ANDROID_KEYSTORE_PATH") ? signingConfigs.release : signingConfigs.debug)',
      );
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
};
