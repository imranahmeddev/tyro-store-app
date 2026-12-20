import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  Phone,
  Printer,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { checkCustomerFraudRatio, dispatchOrderToCourier } from '@/api/client';
import { CourierDispatchModal } from '@/components/CourierDispatchModal';
import { ORDER_STATUS_META, getPaymentMeta } from '@/constants/theme';
import { getDatabase } from '@/db/client';
import {
  getOrderById,
  saveOrderCourierDispatch,
  saveOrderFraudCheck,
  updateOrderOptimistic,
} from '@/db/repositories/ordersRepo';
import { PermissionGuard } from '@/hooks/usePermission';
import { useThemePalette } from '@/hooks/useThemePalette';
import { printOrderReceipt } from '@/printing/thermalPrinter';
import { useSessionStore } from '@/state/sessionStore';
import { CourierDispatchInput, OrderRecord, OrderStatus } from '@/types/domain';
import { formatCurrency, formatShortDateTime } from '@/utils/bd-format';
import { generateUUIDv4 } from '@/utils/uuid';

const QUICK_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'fake',
];

export default function OrderDetailScreen() {
  const palette = useThemePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Number(id);

  const activeTenantId = useSessionStore((s) => s.activeTenantId);
  const profiles = useSessionStore((s) => s.profiles);
  const syncRevision = useSessionStore((s) => s.syncRevision);
  const isOnline = useSessionStore((s) => s.isOnline);
  const refreshOutboxCounts = useSessionStore((s) => s.refreshOutboxCounts);
  const triggerSyncNow = useSessionStore((s) => s.triggerSyncNow);

  const activeProfile = profiles.find((p) => p.tenantId === activeTenantId) ?? null;
  const currency = activeProfile?.currencySymbol ?? '৳';

  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [fraudLoading, setFraudLoading] = useState(false);
  const [courierModalOpen, setCourierModalOpen] = useState(false);
  const [courierSubmitting, setCourierSubmitting] = useState(false);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!activeTenantId || !Number.isFinite(orderId)) return;
    let cancelled = false;
    void (async () => {
      const db = await getDatabase();
      const loaded = await getOrderById(db, activeTenantId, orderId);
      if (!cancelled && loaded) {
        setOrder(loaded);
        setNoteInput(loaded.adminNote ?? '');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, orderId, syncRevision]);

  const handleStatusChange = async (nextStatus: OrderStatus) => {
    if (!activeTenantId || !order || order.status === nextStatus) return;
    try {
      const db = await getDatabase();
      await updateOrderOptimistic(db, activeTenantId, order.id, { status: nextStatus });
      void Haptics.selectionAsync();
      setOrder({ ...order, status: nextStatus, syncState: 'pending' });
      await refreshOutboxCounts();
      if (isOnline) {
        void triggerSyncNow({ replayOnly: true });
      }
    } catch (err) {
      Alert.alert('Update Error', err instanceof Error ? err.message : 'Unable to update status');
    }
  };

  const handleSaveNote = async () => {
    if (!activeTenantId || !order) return;
    try {
      const db = await getDatabase();
      await updateOrderOptimistic(db, activeTenantId, order.id, { adminNote: noteInput });
      setOrder({ ...order, adminNote: noteInput, syncState: 'pending' });
      await refreshOutboxCounts();
      if (isOnline) {
        void triggerSyncNow({ replayOnly: true });
      }
      Alert.alert('Saved', 'Admin note saved locally and queued for sync.');
    } catch (err) {
      Alert.alert('Save Error', err instanceof Error ? err.message : 'Failed to save note');
    }
  };

  const handleFraudCheck = async () => {
    if (!activeProfile || !order || fraudLoading) return;
    if (!isOnline) {
      Alert.alert('Offline', 'Courier fraud ratio check requires an active internet connection.');
      return;
    }
    setFraudLoading(true);
    try {
      const result = await checkCustomerFraudRatio(activeProfile, order.customerPhone);
      const db = await getDatabase();
      await saveOrderFraudCheck(db, activeProfile.tenantId, order.id, result);
      setOrder({ ...order, fraudCheck: result });
    } catch (err) {
      Alert.alert('Fraud Check Unavailable', err instanceof Error ? err.message : 'Check failed');
    } finally {
      setFraudLoading(false);
    }
  };

  const handleCourierDispatch = async (input: CourierDispatchInput) => {
    if (!activeProfile || !order || courierSubmitting) return;
    if (!isOnline) {
      Alert.alert('Offline', 'Booking a live courier consignment requires internet access.');
      return;
    }
    setCourierSubmitting(true);
    try {
      const res = await dispatchOrderToCourier(activeProfile, order.id, input, generateUUIDv4());
      const db = await getDatabase();
      await saveOrderCourierDispatch(db, activeProfile.tenantId, order.id, res);
      setOrder({
        ...order,
        status: 'shipped',
        courierProvider: res.provider,
        courierConsignmentId: res.consignmentId,
        courierTrackingCode: res.trackingCode,
        courierStatus: res.courierStatus,
        syncState: 'synced',
      });
      setCourierModalOpen(false);
      await refreshOutboxCounts();
      Alert.alert('Consignment Booked', `Tracking: ${res.trackingCode || res.consignmentId}`);
    } catch (err) {
      Alert.alert('Courier Booking Failed', err instanceof Error ? err.message : 'Dispatch error');
    } finally {
      setCourierSubmitting(false);
    }
  };

  const handlePrint = async (shareOnly: boolean) => {
    if (!order || !activeProfile || printing) return;
    setPrinting(true);
    try {
      await printOrderReceipt(order, activeProfile.storeName, {
        paperWidth: '58mm',
        shareOnly,
      });
    } catch (err) {
      Alert.alert('Print Error', err instanceof Error ? err.message : 'Unable to print receipt');
    } finally {
      setPrinting(false);
    }
  };

  if (!order) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
        <View style={styles.headerBar}>
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <ArrowLeft size={22} color={palette.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: palette.text }]}>Order Details</Text>
        </View>
        <View style={styles.center}>
          <ActivityIndicator color={palette.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const statusMeta = ORDER_STATUS_META[order.status] ?? {
    label: order.status,
    color: palette.text,
    bg: palette.surfaceElevated,
  };
  const payMeta = getPaymentMeta(order.paymentMethod);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.headerBar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <ArrowLeft size={22} color={palette.text} />
        </Pressable>
        <View style={styles.headerMid}>
          <Text style={[styles.headerTitle, { color: palette.text }]}>#{order.orderNumber}</Text>
          <Text style={[styles.headerSub, { color: palette.textMuted }]}>
            {formatShortDateTime(order.createdAt)}
          </Text>
        </View>
        <Pressable onPress={() => void handlePrint(false)} disabled={printing} hitSlop={8}>
          <Printer size={20} color={palette.primary} />
        </Pressable>
        <Pressable onPress={() => void handlePrint(true)} disabled={printing} hitSlop={8}>
          <Share2 size={20} color={palette.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.rowBetween}>
            <View style={[styles.badge, { backgroundColor: statusMeta.bg }]}>
              <Text style={[styles.badgeText, { color: statusMeta.color }]}>{statusMeta.label}</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: payMeta.bg }]}>
              <Text style={[styles.badgeText, { color: payMeta.color }]}>
                {payMeta.label} · {order.paymentStatus.toUpperCase()}
              </Text>
            </View>
          </View>

          <Text style={[styles.customerName, { color: palette.text }]}>{order.customerName}</Text>
          <Pressable
            onPress={() => void Linking.openURL(`tel:${order.customerPhone}`)}
            style={styles.phoneRow}
          >
            <Phone size={15} color={palette.primary} />
            <Text style={[styles.phoneText, { color: palette.primary }]}>{order.customerPhone}</Text>
          </Pressable>
          <Text style={[styles.address, { color: palette.textMuted }]}>
            {order.shippingAddress}
            {order.city ? `, ${order.city}` : ''}
          </Text>

          {order.paymentTxnId || order.paymentSenderNumber ? (
            <View style={[styles.txnBox, { backgroundColor: palette.surfaceElevated }]}>
              <Text style={[styles.txnText, { color: palette.text }]}>
                Sender: {order.paymentSenderNumber || '—'} · TrxID: {order.paymentTxnId || '—'}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              BD Courier Fraud Ratio
            </Text>
            <Pressable
              onPress={() => void handleFraudCheck()}
              disabled={fraudLoading}
              style={[styles.smallBtn, { backgroundColor: palette.primarySoft }]}
            >
              {fraudLoading ? (
                <ActivityIndicator size="small" color={palette.primary} />
              ) : (
                <Text style={[styles.smallBtnText, { color: palette.primary }]}>
                  Check Now
                </Text>
              )}
            </Pressable>
          </View>

          {order.fraudCheck ? (
            <View style={styles.fraudBox}>
              <View style={styles.rowBetween}>
                <View style={styles.fraudIconRow}>
                  {order.fraudCheck.riskLevel === 'high' ? (
                    <ShieldAlert size={18} color={palette.danger} />
                  ) : (
                    <ShieldCheck size={18} color={palette.success} />
                  )}
                  <Text style={[styles.fraudScore, { color: palette.text }]}>
                    {order.fraudCheck.successRatio}% Delivery Success ({order.fraudCheck.totalDelivered}/
                    {order.fraudCheck.totalParcels})
                  </Text>
                </View>
              </View>
              {order.fraudCheck.couriers.map((c) => (
                <Text key={c.courier} style={[styles.courierRow, { color: palette.textMuted }]}>
                  {c.courier}: {c.successParcel}/{c.totalParcel} delivered ({c.successRatio}%)
                </Text>
              ))}
            </View>
          ) : (
            <Text style={[styles.hint, { color: palette.textMuted }]}>
              Tap Check Now before confirming COD orders to inspect Steadfast/Pathao/RedX return history.
            </Text>
          )}
        </View>

        <PermissionGuard permission="orders.manage">
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: palette.text }]}>Courier Dispatch</Text>
              <Pressable
                onPress={() => setCourierModalOpen(true)}
                style={[styles.smallBtn, { backgroundColor: palette.accent }]}
              >
                <Truck size={14} color="#FFFFFF" />
                <Text style={[styles.smallBtnText, { color: '#FFFFFF' }]}>
                  {order.courierTrackingCode ? 'Re-Book' : 'Send to Courier'}
                </Text>
              </Pressable>
            </View>
            {order.courierProvider ? (
              <Text style={[styles.courierInfo, { color: palette.text }]}>
                Provider: {order.courierProvider.toUpperCase()} · CID:{' '}
                {order.courierConsignmentId || '—'} · Tracking: {order.courierTrackingCode || '—'} (
                {order.courierStatus || 'pending'})
              </Text>
            ) : (
              <Text style={[styles.hint, { color: palette.textMuted }]}>
                Not dispatched yet. Book Steadfast, Pathao, or RedX in one tap.
              </Text>
            )}
          </View>

          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Update Status (Offline-Ready)</Text>
            <View style={styles.statusGrid}>
              {QUICK_STATUSES.map((st) => {
                const active = order.status === st;
                return (
                  <Pressable
                    key={st}
                    onPress={() => void handleStatusChange(st)}
                    style={[
                      styles.statusChip,
                      {
                        backgroundColor: active ? palette.primary : palette.surfaceElevated,
                        borderColor: active ? palette.primary : palette.border,
                      },
                    ]}
                  >
                    <Text style={[styles.statusChipText, { color: active ? palette.primaryText : palette.text }]}>
                      {ORDER_STATUS_META[st]?.label ?? st}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Internal Staff Note</Text>
            <TextInput
              value={noteInput}
              onChangeText={setNoteInput}
              multiline
              placeholder="Add packing or call verification note..."
              placeholderTextColor={palette.textMuted}
              style={[
                styles.noteInput,
                { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated },
              ]}
            />
            <Pressable
              onPress={() => void handleSaveNote()}
              style={[styles.saveNoteBtn, { backgroundColor: palette.primarySoft }]}
            >
              <Text style={[styles.saveNoteText, { color: palette.primary }]}>Save Note</Text>
            </Pressable>
          </View>
        </PermissionGuard>

        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Order Items</Text>
          {(order.items ?? []).map((it) => (
            <View key={it.id} style={[styles.itemRow, { borderTopColor: palette.border }]}>
              <View style={styles.itemLeft}>
                <Text style={[styles.itemName, { color: palette.text }]}>{it.productName}</Text>
                <Text style={[styles.itemMeta, { color: palette.textMuted }]}>
                  {it.variantLabel ? `${it.variantLabel} · ` : ''}Qty {it.quantity} ×{' '}
                  {formatCurrency(it.unitPrice, currency)}
                </Text>
              </View>
              <Text style={[styles.itemTotal, { color: palette.text }]}>
                {formatCurrency(it.lineTotal, currency)}
              </Text>
            </View>
          ))}

          <View style={[styles.totalsBox, { borderTopColor: palette.border }]}>
            <View style={styles.rowBetween}>
              <Text style={{ color: palette.textMuted }}>Subtotal</Text>
              <Text style={{ color: palette.text }}>{formatCurrency(order.subtotal, currency)}</Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: palette.textMuted }}>Shipping</Text>
              <Text style={{ color: palette.text }}>
                {formatCurrency(order.shippingCost, currency)}
              </Text>
            </View>
            {order.discountAmount > 0 ? (
              <View style={styles.rowBetween}>
                <Text style={{ color: palette.textMuted }}>Discount</Text>
                <Text style={{ color: palette.success }}>
                  -{formatCurrency(order.discountAmount, currency)}
                </Text>
              </View>
            ) : null}
            <View style={styles.rowBetween}>
              <Text style={[styles.grandTotalLabel, { color: palette.text }]}>Total</Text>
              <Text style={[styles.grandTotalVal, { color: palette.primary }]}>
                {formatCurrency(order.total, currency)}
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <CourierDispatchModal
        visible={courierModalOpen}
        orderNumber={order.orderNumber}
        submitting={courierSubmitting}
        onClose={() => setCourierModalOpen(false)}
        onDispatch={handleCourierDispatch}
      />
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
    gap: 14,
  },
  headerMid: { flex: 1 },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  headerSub: { fontSize: 12 },
  scroll: { padding: 14, gap: 12, paddingBottom: 32 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  customerName: { fontSize: 17, fontWeight: '700' },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  phoneText: { fontSize: 14, fontWeight: '700' },
  address: { fontSize: 13, lineHeight: 19 },
  txnBox: { padding: 8, borderRadius: 8 },
  txnText: { fontSize: 12, fontWeight: '600' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 5,
  },
  smallBtnText: { fontSize: 12, fontWeight: '700' },
  fraudBox: { gap: 4 },
  fraudIconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fraudScore: { fontSize: 14, fontWeight: '700' },
  courierRow: { fontSize: 12 },
  hint: { fontSize: 12, lineHeight: 17 },
  courierInfo: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statusChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusChipText: { fontSize: 12, fontWeight: '700' },
  noteInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    minHeight: 72,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  saveNoteBtn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  saveNoteText: { fontSize: 13, fontWeight: '700' },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  itemLeft: { flex: 1, gap: 2 },
  itemName: { fontSize: 14, fontWeight: '600' },
  itemMeta: { fontSize: 12 },
  itemTotal: { fontSize: 14, fontWeight: '700' },
  totalsBox: { borderTopWidth: 1, paddingTop: 10, gap: 6 },
  grandTotalLabel: { fontSize: 15, fontWeight: '800' },
  grandTotalVal: { fontSize: 17, fontWeight: '800' },
});
