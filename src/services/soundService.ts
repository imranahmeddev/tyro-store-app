import * as Haptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';

// Static asset require so Metro bundles the MP3 into release builds cleanly
const ORDER_CHIME_ASSET = require('../../assets/sounds/woo_commerce_order.mp3');

/**
 * Plays the custom WooCommerce/Tyro "Cha-Ching" order alert sound via expo-audio
 * (New Architecture TurboModule compatible) alongside haptic feedback.
 */
export async function playOrderAlertSound(): Promise<void> {
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (Platform.OS !== 'web') {
      Vibration.vibrate([0, 80, 60, 120]);
    }
  } catch {
    // Non-fatal vibration failure
  }

  try {
    const ExpoAudio = await import('expo-audio');
    if (typeof ExpoAudio.createAudioPlayer === 'function') {
      const player = ExpoAudio.createAudioPlayer(ORDER_CHIME_ASSET);
      player.play();
      setTimeout(() => {
        try {
          player.remove();
        } catch {
          // ignore cleanup error
        }
      }, 4500);
    }
  } catch (err) {
    console.warn('[SoundService] Audio playback note:', err);
  }
}
