import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { apiClient, TenantScopedRequestConfig } from '@/api/client';
import { StoreProfile } from '@/types/domain';
import { generateUUIDv4 } from '@/utils/uuid';

export interface CompressedImageAsset {
  uri: string;
  width: number;
  height: number;
}

/**
 * Picks an image and compresses/resizes it to <= 1200px JPEG (75% quality)
 * to save 3G/4G merchant bandwidth across Bangladesh.
 */
export async function pickAndCompressProductImage(): Promise<CompressedImageAsset | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Photo library permission is required to upload product images.');
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 1,
  });

  if (picked.canceled || !picked.assets?.[0]) {
    return null;
  }

  const asset = picked.assets[0];
  const actions: ImageManipulator.Action[] = [];
  if (asset.width > 1200) {
    actions.push({ resize: { width: 1200 } });
  }

  const manipulated = await ImageManipulator.manipulateAsync(asset.uri, actions, {
    compress: 0.75,
    format: ImageManipulator.SaveFormat.JPEG,
  });

  return {
    uri: manipulated.uri,
    width: manipulated.width,
    height: manipulated.height,
  };
}

export async function uploadCompressedProductImage(
  profile: StoreProfile,
  productId: number,
  asset: CompressedImageAsset
): Promise<string> {
  const formData = new FormData();
  formData.append('product_id', String(productId));
  formData.append('image', {
    uri: asset.uri,
    name: `product_${productId}_${Date.now()}.jpg`,
    type: 'image/jpeg',
  } as unknown as Blob);

  const { data } = await apiClient.request<{ url?: string; image_url?: string }>({
    method: 'POST',
    url: '/api/v1/mobile/products/media',
    data: formData,
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    tenantId: profile.tenantId,
    baseUrlOverride: profile.baseUrl,
    serverStoreIdOverride: profile.serverStoreId,
    idempotencyKey: generateUUIDv4(),
  } as TenantScopedRequestConfig);

  return data?.url ?? data?.image_url ?? asset.uri;
}
