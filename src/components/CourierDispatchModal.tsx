import { Truck, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { CourierDispatchInput, CourierProvider } from '@/types/domain';

interface CourierDispatchModalProps {
  visible: boolean;
  orderNumber: string;
  submitting: boolean;
  onClose: () => void;
  onDispatch: (input: CourierDispatchInput) => Promise<void>;
}

const PROVIDERS: { id: CourierProvider; label: string; hint: string }[] = [
  { id: 'steadfast', label: 'Steadfast Courier', hint: 'Instant consignment & tracking code' },
  { id: 'pathao', label: 'Pathao Courier', hint: 'Requires City/Zone/Area IDs if manual' },
  { id: 'redx', label: 'RedX Delivery', hint: 'Standard BD parcel booking' },
];

export function CourierDispatchModal({
  visible,
  orderNumber,
  submitting,
  onClose,
  onDispatch,
}: CourierDispatchModalProps) {
  const palette = useThemePalette();
  const [provider, setProvider] = useState<CourierProvider>('steadfast');
  const [note, setNote] = useState('');
  const [cityId, setCityId] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [areaId, setAreaId] = useState('');

  const handleConfirm = async () => {
    if (submitting) return;
    await onDispatch({
      provider,
      note: note.trim() || undefined,
      cityId: cityId ? Number(cityId) : undefined,
      zoneId: zoneId ? Number(zoneId) : undefined,
      areaId: areaId ? Number(areaId) : undefined,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Truck size={20} color={palette.primary} />
              <Text style={[styles.title, { color: palette.text }]}>
                Book Courier · #{orderNumber}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <X size={20} color={palette.textMuted} />
            </Pressable>
          </View>

          <View style={styles.providers}>
            {PROVIDERS.map((p) => {
              const selected = provider === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setProvider(p.id)}
                  style={[
                    styles.providerCard,
                    {
                      borderColor: selected ? palette.primary : palette.border,
                      backgroundColor: selected ? palette.primarySoft : palette.surfaceElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.providerName,
                      { color: selected ? palette.primary : palette.text },
                    ]}
                  >
                    {p.label}
                  </Text>
                  <Text style={[styles.providerHint, { color: palette.textMuted }]}>
                    {p.hint}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {provider === 'pathao' ? (
            <View style={styles.pathaoRow}>
              <TextInput
                value={cityId}
                onChangeText={setCityId}
                placeholder="City ID"
                placeholderTextColor={palette.textMuted}
                keyboardType="number-pad"
                style={[
                  styles.smallInput,
                  { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated },
                ]}
              />
              <TextInput
                value={zoneId}
                onChangeText={setZoneId}
                placeholder="Zone ID"
                placeholderTextColor={palette.textMuted}
                keyboardType="number-pad"
                style={[
                  styles.smallInput,
                  { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated },
                ]}
              />
              <TextInput
                value={areaId}
                onChangeText={setAreaId}
                placeholder="Area ID"
                placeholderTextColor={palette.textMuted}
                keyboardType="number-pad"
                style={[
                  styles.smallInput,
                  { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated },
                ]}
              />
            </View>
          ) : null}

          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Delivery instruction / special note (optional)"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceElevated },
            ]}
          />

          <Pressable
            onPress={() => void handleConfirm()}
            disabled={submitting}
            style={[
              styles.submitBtn,
              { backgroundColor: submitting ? palette.textMuted : palette.accent },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>Confirm & Book Consignment</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  providers: {
    gap: 8,
  },
  providerCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  providerName: {
    fontSize: 14,
    fontWeight: '700',
  },
  providerHint: {
    fontSize: 12,
    marginTop: 2,
  },
  pathaoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  submitBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
