import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppPalette } from '@/constants/theme';
import { ProductRecord } from '@/types/domain';
import { formatCurrency } from '@/utils/bd-format';

const DEFAULT_BLURHASH = 'L6PZfSi_.AyE_3t7t7R**0o#DgR4';

interface ProductListRowProps {
  product: ProductRecord;
  currencySymbol: string;
  palette: AppPalette;
  onPressProduct: (productId: number) => void;
}

function ProductListRowBase({
  product,
  currencySymbol,
  palette,
  onPressProduct,
}: ProductListRowProps) {
  const handlePress = React.useCallback(() => {
    onPressProduct(product.id);
  }, [onPressProduct, product.id]);

  const lowStock = product.stock <= 5;

  return (
    <Pressable
      onPress={handlePress}
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor:
            product.syncState === 'conflict'
              ? palette.danger
              : product.syncState === 'pending'
              ? palette.warning
              : palette.border,
        },
      ]}
    >
      <Image
        source={product.primaryImage || undefined}
        recyclingKey={String(product.id)}
        placeholder={{ blurhash: product.blurhash || DEFAULT_BLURHASH }}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={150}
        style={[styles.thumb, { backgroundColor: palette.surfaceElevated }]}
      />

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>
            {product.name}
          </Text>
          <Text style={[styles.price, { color: palette.primary }]}>
            {formatCurrency(product.price, currencySymbol)}
          </Text>
        </View>

        <Text style={[styles.sku, { color: palette.textMuted }]} numberOfLines={1}>
          SKU: {product.sku || `PRD-${product.id}`} · Sold: {product.salesCount}
        </Text>

        <View style={styles.metaRow}>
          <View
            style={[
              styles.badge,
              { backgroundColor: lowStock ? palette.dangerSoft : palette.successSoft },
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                { color: lowStock ? palette.danger : palette.success },
              ]}
            >
              Stock: {product.stock}
            </Text>
          </View>

          <View
            style={[
              styles.badge,
              {
                backgroundColor: product.isActive
                  ? palette.infoSoft
                  : palette.surfaceElevated,
              },
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                { color: product.isActive ? palette.info : palette.textMuted },
              ]}
            >
              {product.isActive ? 'Active' : 'Draft'}
            </Text>
          </View>

          {product.syncState !== 'synced' ? (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor:
                    product.syncState === 'conflict'
                      ? palette.dangerSoft
                      : palette.warningSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  {
                    color:
                      product.syncState === 'conflict' ? palette.danger : palette.warning,
                  },
                ]}
              >
                {product.syncState === 'conflict' ? 'Conflict' : 'Queued'}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export const ProductListRow = React.memo(ProductListRowBase);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    marginHorizontal: 14,
    marginVertical: 5,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
    alignItems: 'center',
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 10,
  },
  body: {
    flex: 1,
    gap: 5,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  price: {
    fontSize: 14,
    fontWeight: '700',
  },
  sku: {
    fontSize: 12,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
