import * as Crypto from 'expo-crypto';

/**
 * Generates an RFC4122 UUIDv4 string for X-Idempotency-Key and local outbox IDs.
 * Uses expo-crypto on native and falls back cleanly in Jest/Node test environments.
 */
export function generateUUIDv4(): string {
  if (typeof Crypto?.randomUUID === 'function') {
    return Crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  // Fallback RFC4122 v4 using Math.random only when WebCrypto/ExpoCrypto is unavailable
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function isValidUUIDv4(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
