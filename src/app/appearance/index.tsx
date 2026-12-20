import { router } from 'expo-router';
import { ArrowLeft, Check, Moon, Palette, RefreshCw, Smartphone, Sun } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BENTO_PALETTE_META,
  BentoPaletteId,
  ThemeDensity,
  ThemeMode,
  ThemeRadius,
} from '@/constants/theme';
import { useThemePalette } from '@/hooks/useThemePalette';
import { useSessionStore } from '@/state/sessionStore';

export default function AppearanceScreen() {
  const palette = useThemePalette();
  const themePrefs = useSessionStore((s) => s.themePrefs);
  const updateThemePrefs = useSessionStore((s) => s.updateThemePrefs);
  const syncThemeFromWeb = useSessionStore((s) => s.syncThemeFromWeb);
  const [pulling, setPulling] = useState(false);

  const handlePull = async () => {
    setPulling(true);
    try {
      await syncThemeFromWeb();
    } finally {
      setPulling(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={20} color={palette.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]}>Appearance & Bento Theme</Text>
        <Pressable
          onPress={() => void handlePull()}
          disabled={pulling}
          style={[styles.syncBtn, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
        >
          <RefreshCw size={14} color={palette.accent} />
          <Text style={[styles.syncBtnText, { color: palette.text }]}>{pulling ? '...' : 'Sync'}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Mode Selector */}
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Color Mode</Text>
          <View style={styles.segmentRow}>
            {(
              [
                { id: 'light', label: 'Light', Icon: Sun },
                { id: 'dark', label: 'Dark', Icon: Moon },
                { id: 'system', label: 'System', Icon: Smartphone },
              ] as { id: ThemeMode; label: string; Icon: any }[]
            ).map(({ id, label, Icon }) => {
              const active = themePrefs.mode === id;
              return (
                <Pressable
                  key={id}
                  onPress={() => void updateThemePrefs({ mode: id })}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: active ? palette.primary : palette.surfaceElevated,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Icon size={15} color={active ? palette.primaryText : palette.text} />
                  <Text
                    style={[
                      styles.segmentLabel,
                      { color: active ? palette.primaryText : palette.text },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 6 Bento Palettes */}
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
          <View style={styles.titleRow}>
            <Palette size={17} color={palette.accent} />
            <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 0 }]}>
              Bento Color Palette
            </Text>
          </View>
          <Text style={[styles.hint, { color: palette.textMuted }]}>
            Shared 1:1 with your Web Admin Theme Customizer.
          </Text>

          <View style={styles.paletteGrid}>
            {(Object.keys(BENTO_PALETTE_META) as BentoPaletteId[]).map((key) => {
              const preset = BENTO_PALETTE_META[key];
              const active = themePrefs.palette === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => void updateThemePrefs({ palette: key })}
                  style={[
                    styles.paletteCard,
                    {
                      backgroundColor: palette.surfaceElevated,
                      borderColor: active ? palette.accent : palette.border,
                      borderWidth: active ? 2 : 1,
                    },
                  ]}
                >
                  <View style={styles.swatchRow}>
                    <View style={[styles.swatchDot, { backgroundColor: preset.chart1 }]} />
                    <View style={[styles.swatchDot, { backgroundColor: preset.chart2 }]} />
                    <View style={[styles.swatchDot, { backgroundColor: preset.chart3 }]} />
                    {active ? <Check size={14} color={palette.accent} style={{ marginLeft: 'auto' }} /> : null}
                  </View>
                  <Text style={[styles.paletteName, { color: palette.text }]}>{preset.name}</Text>
                  <Text style={[styles.paletteDesc, { color: palette.textMuted }]} numberOfLines={1}>
                    {preset.description}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Radius & Density */}
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Corner Radius</Text>
          <View style={styles.segmentRow}>
            {(['sharp', 'modern', 'bento'] as ThemeRadius[]).map((r) => {
              const active = themePrefs.radius === r;
              return (
                <Pressable
                  key={r}
                  onPress={() => void updateThemePrefs({ radius: r })}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: active ? palette.primary : palette.surfaceElevated,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.segmentLabel, { color: active ? palette.primaryText : palette.text, textTransform: 'capitalize' }]}>
                    {r}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.sectionTitle, { color: palette.text, marginTop: 14 }]}>Layout Density</Text>
          <View style={styles.segmentRow}>
            {(['comfortable', 'compact'] as ThemeDensity[]).map((d) => {
              const active = themePrefs.density === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => void updateThemePrefs({ density: d })}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: active ? palette.primary : palette.surfaceElevated,
                      borderColor: active ? palette.primary : palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.segmentLabel, { color: active ? palette.primaryText : palette.text, textTransform: 'capitalize' }]}>
                    {d}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Web Sync Toggle */}
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, borderRadius: palette.radiusCard ?? 16 }]}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.sectionTitle, { color: palette.text, marginBottom: 2 }]}>
                Sync with Web Admin
              </Text>
              <Text style={[styles.hint, { color: palette.textMuted, marginBottom: 0 }]}>
                Automatically sync theme changes with your Web Admin profile.
              </Text>
            </View>
            <Switch
              value={themePrefs.syncWithWeb}
              onValueChange={(val) => void updateThemePrefs({ syncWithWeb: val }, { skipRemote: true })}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  syncBtnText: { fontSize: 12, fontWeight: '600' },
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { padding: 16, borderWidth: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  sectionTitle: { fontSize: 14, fontWeight: '700', marginBottom: 10 },
  hint: { fontSize: 12, marginBottom: 12 },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  segmentLabel: { fontSize: 13, fontWeight: '600' },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  paletteCard: { width: '48%', padding: 12, borderRadius: 12 },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 8 },
  swatchDot: { width: 12, height: 12, borderRadius: 6 },
  paletteName: { fontSize: 13, fontWeight: '700' },
  paletteDesc: { fontSize: 11, marginTop: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
