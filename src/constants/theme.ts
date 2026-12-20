import { OrderStatus, PaymentMethod } from '@/types/domain';

export type ThemeMode = 'light' | 'dark' | 'system';
export type BentoPaletteId =
  | 'admincn'
  | 'commerceo'
  | 'emerald'
  | 'violet'
  | 'sunset'
  | 'crimson';
export type ThemeRadius = 'sharp' | 'modern' | 'bento';
export type ThemeDensity = 'comfortable' | 'compact';

export interface MobileThemePrefs {
  mode: ThemeMode;
  palette: BentoPaletteId;
  radius: ThemeRadius;
  density: ThemeDensity;
  syncWithWeb: boolean;
}

export const DEFAULT_MOBILE_THEME_PREFS: MobileThemePrefs = {
  mode: 'light',
  palette: 'admincn',
  radius: 'bento',
  density: 'comfortable',
  syncWithWeb: true,
};

export interface BentoPalettePreset {
  id: BentoPaletteId;
  name: string;
  description: string;
  primary: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  chart1: string;
  chart2: string;
  chart3: string;
  chart4: string;
  chart5: string;
}

export const BENTO_PALETTE_META: Record<BentoPaletteId, BentoPalettePreset> = {
  admincn: {
    id: 'admincn',
    name: 'AdminCN Teal',
    description: 'Monochrome shell + teal & coral',
    primary: '#09090B',
    primarySoft: '#F4F4F5',
    accent: '#0D9488',
    accentSoft: '#F0FDFA',
    chart1: '#0D9488',
    chart2: '#F97316',
    chart3: '#F59E0B',
    chart4: '#0F4C5C',
    chart5: '#E11D48',
  },
  commerceo: {
    id: 'commerceo',
    name: 'CommerceO',
    description: 'Crisp indigo + emerald',
    primary: '#09090B',
    primarySoft: '#EEF2FF',
    accent: '#4F46E5',
    accentSoft: '#EEF2FF',
    chart1: '#4F46E5',
    chart2: '#10B981',
    chart3: '#F59E0B',
    chart4: '#0EA5E9',
    chart5: '#E11D48',
  },
  emerald: {
    id: 'emerald',
    name: 'BD Emerald',
    description: 'Deep emerald + warm amber',
    primary: '#065F46',
    primarySoft: '#ECFDF5',
    accent: '#10B981',
    accentSoft: '#ECFDF5',
    chart1: '#10B981',
    chart2: '#F59E0B',
    chart3: '#0D9488',
    chart4: '#0F766E',
    chart5: '#E11D48',
  },
  violet: {
    id: 'violet',
    name: 'Studio Violet',
    description: 'Royal violet + cyan',
    primary: '#4C1D95',
    primarySoft: '#F5F3FF',
    accent: '#7C3AED',
    accentSoft: '#F5F3FF',
    chart1: '#7C3AED',
    chart2: '#06B6D4',
    chart3: '#F59E0B',
    chart4: '#4F46E5',
    chart5: '#E11D48',
  },
  sunset: {
    id: 'sunset',
    name: 'TYRO Sunset',
    description: 'Signature orange + slate',
    primary: '#09090B',
    primarySoft: '#FFF7ED',
    accent: '#F97316',
    accentSoft: '#FFF7ED',
    chart1: '#F97316',
    chart2: '#0D9488',
    chart3: '#F59E0B',
    chart4: '#0F4C5C',
    chart5: '#E11D48',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson Pro',
    description: 'Bold rose + slate teal',
    primary: '#9F1239',
    primarySoft: '#FFF1F2',
    accent: '#E11D48',
    accentSoft: '#FFF1F2',
    chart1: '#E11D48',
    chart2: '#0D9488',
    chart3: '#F59E0B',
    chart4: '#0F4C5C',
    chart5: '#6366F1',
  },
};

export interface AppPalette {
  mode: 'light' | 'dark';
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  tabBar: string;
  chart1?: string;
  chart2?: string;
  chart3?: string;
  chart4?: string;
  chart5?: string;
  radiusCard?: number;
  densityCompact?: boolean;
}

export function buildMobilePalette(
  resolvedMode: 'light' | 'dark',
  paletteId: BentoPaletteId = 'admincn',
  radius: ThemeRadius = 'bento',
  density: ThemeDensity = 'comfortable'
): AppPalette {
  const preset = BENTO_PALETTE_META[paletteId] ?? BENTO_PALETTE_META.admincn;
  const radiusCard = radius === 'sharp' ? 8 : radius === 'modern' ? 12 : 16;
  const densityCompact = density === 'compact';

  if (resolvedMode === 'dark') {
    return {
      mode: 'dark',
      background: '#09090B',
      surface: '#111113',
      surfaceElevated: '#18181B',
      border: '#27272A',
      text: '#FAFAFA',
      textMuted: '#A1A1AA',
      primary: '#FAFAFA',
      primaryText: '#09090B',
      primarySoft: 'rgba(255,255,255,0.08)',
      accent: preset.accent,
      accentSoft: 'rgba(20,184,166,0.16)',
      success: '#34D399',
      successSoft: 'rgba(16,185,129,0.16)',
      warning: '#FBBF24',
      warningSoft: 'rgba(245,158,11,0.16)',
      danger: '#FB7185',
      dangerSoft: 'rgba(225,29,72,0.16)',
      info: '#38BDF8',
      infoSoft: 'rgba(56,189,248,0.16)',
      tabBar: '#111113',
      chart1: preset.chart1,
      chart2: preset.chart2,
      chart3: preset.chart3,
      chart4: preset.chart4,
      chart5: preset.chart5,
      radiusCard,
      densityCompact,
    };
  }

  return {
    mode: 'light',
    background: '#F8F9FA',
    surface: '#FFFFFF',
    surfaceElevated: '#F4F4F5',
    border: '#E5E7EB',
    text: '#09090B',
    textMuted: '#71717A',
    primary: preset.primary,
    primaryText: '#FFFFFF',
    primarySoft: preset.primarySoft,
    accent: preset.accent,
    accentSoft: preset.accentSoft,
    success: '#0D9488',
    successSoft: '#F0FDFA',
    warning: '#D97706',
    warningSoft: '#FFFBEB',
    danger: '#E11D48',
    dangerSoft: '#FFF1F2',
    info: '#0284C7',
    infoSoft: '#F0F9FF',
    tabBar: '#FFFFFF',
    chart1: preset.chart1,
    chart2: preset.chart2,
    chart3: preset.chart3,
    chart4: preset.chart4,
    chart5: preset.chart5,
    radiusCard,
    densityCompact,
  };
}

/**
 * TYRO eCom Orbit Brand Palette (Light):
 * Ink #0A0A0A · Paper #FAFAFA · Orbit Orange #FF4D00 · Line #E5E5E5
 */
export const LIGHT_PALETTE: AppPalette = {
  mode: 'light',
  background: '#FAFAFA',
  surface: '#FFFFFF',
  surfaceElevated: '#F3F4F6',
  border: '#E5E5E5',
  text: '#0A0A0A',
  textMuted: '#6B7280',
  primary: '#0A0A0A',
  primaryText: '#FFFFFF',
  primarySoft: '#F3F4F6',
  accent: '#FF4D00',
  accentSoft: '#FFF1EB',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  info: '#0369A1',
  infoSoft: '#E0F2FE',
  tabBar: '#FFFFFF',
};

/**
 * TYRO eCom Orbit Brand Palette (Dark):
 * Ink #0A0A0A · Surface #171717 · Orbit Orange #FF4D00 · Line #262626
 */
export const DARK_PALETTE: AppPalette = {
  mode: 'dark',
  background: '#0A0A0A',
  surface: '#171717',
  surfaceElevated: '#262626',
  border: '#262626',
  text: '#FAFAFA',
  textMuted: '#A3A3A3',
  primary: '#FAFAFA',
  primaryText: '#0A0A0A',
  primarySoft: '#262626',
  accent: '#FF4D00',
  accentSoft: '#2A1205',
  success: '#22C55E',
  successSoft: '#052E16',
  warning: '#FBBF24',
  warningSoft: '#451A03',
  danger: '#F87171',
  dangerSoft: '#450A0A',
  info: '#38BDF8',
  infoSoft: '#0C4A6E',
  tabBar: '#0A0A0A',
};

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; color: string; bg: string }
> = {
  pending: { label: 'Pending', color: '#B45309', bg: '#FEF3C7' },
  confirmed: { label: 'Confirmed', color: '#0369A1', bg: '#E0F2FE' },
  processing: { label: 'Processing', color: '#FF4D00', bg: '#FFF1EB' },
  shipped: { label: 'In Courier', color: '#0F766E', bg: '#CCFBF1' },
  delivered: { label: 'Delivered', color: '#16A34A', bg: '#DCFCE7' },
  completed: { label: 'Completed', color: '#166534', bg: '#BBF7D0' },
  cancelled: { label: 'Cancelled', color: '#DC2626', bg: '#FEE2E2' },
  returned: { label: 'Returned', color: '#991B1B', bg: '#FECACA' },
  fake: { label: 'Fake / Risk', color: '#7F1D1D', bg: '#FEE2E2' },
};

export const PAYMENT_METHOD_META: Record<string, { label: string; color: string; bg: string }> = {
  cod: { label: 'COD', color: '#0A0A0A', bg: '#F3F4F6' },
  bkash: { label: 'bKash', color: '#BE185D', bg: '#FCE7F3' },
  nagad: { label: 'Nagad', color: '#FF4D00', bg: '#FFF1EB' },
  sslcommerz: { label: 'SSLCommerz', color: '#1D4ED8', bg: '#DBEAFE' },
};

export function getPaymentMeta(method: PaymentMethod) {
  const key = String(method || 'cod').toLowerCase();
  return PAYMENT_METHOD_META[key] ?? { label: method.toUpperCase(), color: '#0A0A0A', bg: '#F3F4F6' };
}
