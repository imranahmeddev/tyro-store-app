import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppPalette, ORDER_STATUS_META, getPaymentMeta } from '@/constants/theme';
import { OrderRecord } from '@/types/domain';
import { formatCurrency, formatRelativeTime } from '@/utils/bd-format';

interface OrderListRowProps {
  order: OrderRecord;
  currencySymbol: string;
  palette: AppPalette;
  onPressOrder: (orderId: number) => void;
}

function OrderListRowBase({
  order,
  currencySymbol,
  palette,
  onPressOrder,
}: OrderListRowProps) {
  const statusMeta = ORDER_STATUS_META[order.status] ?? {
    label: order.status,
    color: palette.text,
    bg: palette.surfaceElevated,
  };
  const payMeta = getPaymentMeta(order.paymentMethod);

  const handlePress = React.useCallback(() => {
    onPressOrder(order.id);
  }, [onPressOrder, order.id]);

  return (
    <Pressable
      onPress={handlePress}
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderRadius: palette.radiusCard ?? 16,
          borderColor:
            order.syncState === 'conflict'
              ? palette.danger
              : order.syncState === 'pending'
              ? palette.warning
              : palette.border,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.orderTitleRow}>
          <Text style={[styles.orderNum, { color: palette.text }]}>#{order.orderNumber}</Text>
          {order.syncState !== 'synced' ? (
            <View
              style={[
                styles.syncPill,
                {
                  backgroundColor:
                    order.syncState === 'conflict' ? palette.dangerSoft : palette.warningSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.syncText,
                  { color: order.syncState === 'conflict' ? palette.danger : palette.warning },
                ]}
              >
                {order.syncState === 'conflict' ? 'Conflict' : 'Pending Sync'}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.total, { color: palette.text, fontVariant: ['tabular-nums'] }]}>
          {formatCurrency(order.total, currencySymbol)}
        </Text>
      </View>

      <View style={styles.midRow}>
        <Text style={[styles.customer, { color: palette.text }]} numberOfLines={1}>
          {order.customerName} · {order.customerPhone}
        </Text>
        <Text style={[styles.time, { color: palette.textMuted }]}>
          {formatRelativeTime(order.createdAt)}
        </Text>
      </View>

      <View style={styles.bottomRow}>
        <View style={styles.badges}>
          <View style={[styles.badge, { backgroundColor: statusMeta.bg }]}>
            <Text style={[styles.badgeText, { color: statusMeta.color }]}>
              {statusMeta.label}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: payMeta.bg }]}>
            <Text style={[styles.badgeText, { color: payMeta.color }]}>{payMeta.label}</Text>
          </View>
          {order.courierProvider ? (
            <View style={[styles.badge, { backgroundColor: palette.infoSoft }]}>
              <Text style={[styles.badgeText, { color: palette.info }]}>
                {order.courierProvider.toUpperCase()}
              </Text>
            </View>
          ) : null}
        </View>

        {order.fraudCheck ? (
          <Text
            style={[
              styles.fraudText,
              {
                color:
                  order.fraudCheck.riskLevel === 'low'
                    ? palette.success
                    : order.fraudCheck.riskLevel === 'medium'
                    ? palette.warning
                    : palette.danger,
              },
            ]}
          >
            {order.fraudCheck.successRatio}% Deliv
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export const OrderListRow = React.memo(OrderListRowBase);

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 14,
    marginVertical: 5,
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    gap: 7,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orderNum: {
    fontSize: 15,
    fontWeight: '700',
  },
  syncPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  syncText: {
    fontSize: 10,
    fontWeight: '700',
  },
  total: {
    fontSize: 15,
    fontWeight: '700',
  },
  midRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  customer: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  time: {
    fontSize: 11,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fraudText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
