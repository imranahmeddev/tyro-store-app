import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Camera, Minus, Plus } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getDatabase } from '@/db/client';
import { getProductById, updateProductOptimistic } from '@/db/repositories/productsRepo';
import { PermissionGuard } from '@/hooks/usePermission';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';
import { ProductRecord } from '@/types/domain';
import {
  pickAndCompressProductImage,
  uploadCompressedProductImage,
} from '@/utils/imageUpload';

export default function ProductDetailScreen() {
  const palette = useThemePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Number(id);

  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const syncRevision = useSessionStore((s) => s.syncRevision);
  const isOnline = useSessionStore((s) => s.isOnline);
  const refreshOutboxCounts = useSessionStore((s) => s.refreshOutboxCounts);
  const triggerSyncNow = useSessionStore((s) => s.triggerSyncNow);

  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;

  const [product, setProduct] = useState<ProductRecord | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const [stockInput, setStockInput] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!activeTenantId || !Number.isFinite(productId)) return;
    let cancelled = false;
    void (async () => {
      const db = await getDatabase();
      const loaded = await getProductById(db, activeTenantId, productId);
      if (!cancelled && loaded) {
        setProduct(loaded);
        setPriceInput(String(loaded.price));
        setStockInput(String(loaded.stock));
        setIsActive(loaded.isActive);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, productId, syncRevision]);

  const handleSaveChanges = async () => {
    if (!activeTenantId || !product) return;
    const price = Number(priceInput);
    const stock = Math.max(0, Math.floor(Number(stockInput) || 0));
    if (!Number.isFinite(price) || price < 0) {
      Alert.alert('Invalid Price', 'Enter a valid non-negative price.');
      return;
    }

    try {
      const db = await getDatabase();
      await updateProductOptimistic(db, activeTenantId, product.id, {
        price,
        stock,
        isActive,
      });
      setProduct({ ...product, price, stock, isActive, syncState: 'pending' });
      await refreshOutboxCounts();
      if (isOnline) {
        void triggerSyncNow({ replayOnly: true });
      }
      Alert.alert('Saved', 'Product changes saved locally and queued for sync.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to save product');
    }
  };

  const handleUploadCompressedImage = async () => {
    if (!activeProfile || !product || uploading) return;
    if (!isOnline) {
      Alert.alert('Offline', 'Image upload requires an active network connection.');
      return;
    }
    setUploading(true);
    try {
      const asset = await pickAndCompressProductImage();
      if (!asset) return;
      const uploadedUrl = await uploadCompressedProductImage(activeProfile, product.id, asset);
      setProduct({ ...product, primaryImage: uploadedUrl });
      Alert.alert('Uploaded', 'Compressed product image uploaded successfully.');
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Could not upload image');
    } finally {
      setUploading(false);
    }
  };

  if (!product) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
        <View style={styles.headerBar}>
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <ArrowLeft size={22} color={palette.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: palette.text }]}>Product Details</Text>
        </View>
        <View style={styles.center}>
          <ActivityIndicator color={palette.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.headerBar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <ArrowLeft size={22} color={palette.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]} numberOfLines={1}>
          {product.name}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.heroRow}>
            <Image
              source={product.primaryImage || undefined}
              contentFit="cover"
              cachePolicy="memory-disk"
              style={[styles.heroImg, { backgroundColor: palette.surfaceElevated }]}
            />
            <View style={styles.heroMeta}>
              <Text style={[styles.productName, { color: palette.text }]}>{product.name}</Text>
              <Text style={[styles.skuText, { color: palette.textMuted }]}>
                SKU: {product.sku || `PRD-${product.id}`}
              </Text>
              <PermissionGuard permission="products.create">
                <Pressable
                  onPress={() => void handleUploadCompressedImage()}
                  disabled={uploading}
                  style={[styles.uploadBtn, { backgroundColor: palette.primarySoft }]}
                >
                  <Camera size={14} color={palette.primary} />
                  <Text style={[styles.uploadText, { color: palette.primary }]}>
                    {uploading ? 'Compressing...' : 'Update Photo'}
                  </Text>
                </Pressable>
              </PermissionGuard>
            </View>
          </View>
        </View>

        <PermissionGuard
          permission="products.create"
          fallback={
            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Text style={{ color: palette.textMuted }}>
                Read-only access: your staff role does not permit editing price or stock.
              </Text>
            </View>
          }
        >
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              Quick Price & Stock Edit (Offline-Ready)
            </Text>

            <Text style={[styles.label, { color: palette.textMuted }]}>Selling Price</Text>
            <TextInput
              value={priceInput}
              onChangeText={setPriceInput}
              keyboardType="decimal-pad"
              style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}
            />

            <Text style={[styles.label, { color: palette.textMuted }]}>Stock Quantity</Text>
            <View style={styles.stepperRow}>
              <Pressable
                onPress={() => setStockInput(String(Math.max(0, (Number(stockInput) || 0) - 1)))}
                style={[styles.stepBtn, { borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}
              >
                <Minus size={18} color={palette.text} />
              </Pressable>
              <TextInput
                value={stockInput}
                onChangeText={setStockInput}
                keyboardType="number-pad"
                style={[styles.stepInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}
              />
              <Pressable
                onPress={() => setStockInput(String((Number(stockInput) || 0) + 1))}
                style={[styles.stepBtn, { borderColor: palette.border, backgroundColor: palette.surfaceElevated }]}
              >
                <Plus size={18} color={palette.text} />
              </Pressable>
            </View>

            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: palette.text }]}>Published / Active</Text>
              <Switch value={isActive} onValueChange={setIsActive} />
            </View>

            <Pressable
              onPress={() => void handleSaveChanges()}
              style={[styles.saveBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={styles.saveText}>Save Changes</Text>
            </Pressable>
          </View>
        </PermissionGuard>

        {product.variants && product.variants.length > 0 ? (
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              Variants ({product.variants.length})
            </Text>
            {product.variants.map((v) => (
              <View key={v.id} style={[styles.variantRow, { borderTopColor: palette.border }]}>
                <View style={styles.variantLeft}>
                  <Text style={[styles.variantName, { color: palette.text }]}>
                    {v.label || v.value}
                  </Text>
                  <Text style={[styles.variantSku, { color: palette.textMuted }]}>
                    SKU: {v.sku || '—'}
                  </Text>
                </View>
                <Text style={[styles.variantStock, { color: palette.text }]}>
                  Stock: {v.stock}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  headerTitle: { flex: 1, fontSize: 16, fontWeight: '800' },
  scroll: { padding: 14, gap: 12, paddingBottom: 32 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  heroRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  heroImg: { width: 84, height: 84, borderRadius: 12 },
  heroMeta: { flex: 1, gap: 6 },
  productName: { fontSize: 16, fontWeight: '700' },
  skuText: { fontSize: 12 },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 5,
  },
  uploadText: { fontSize: 12, fontWeight: '700' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepInput: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  switchLabel: { fontSize: 14, fontWeight: '600' },
  saveBtn: { paddingVertical: 13, borderRadius: 12, alignItems: 'center', marginTop: 4 },
  saveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  variantRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
  },
  variantLeft: { gap: 2 },
  variantName: { fontSize: 14, fontWeight: '600' },
  variantSku: { fontSize: 12 },
  variantStock: { fontSize: 13, fontWeight: '700' },
});
