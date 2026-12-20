/**
 * Normalizes Bangladeshi mobile numbers to 11-digit 01XXXXXXXXX format,
 * matching backend services/bdcommerce.go NormalizeBDPhone.
 */
export function normalizeBDPhone(phone: string): string {
  const digits = phone.trim().replace(/[^0-9]/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return digits.slice(2);
  }
  if (digits.startsWith('88') && digits.length === 13) {
    return digits.slice(2);
  }
  return digits;
}

export function isValidBDPhone(phone: string): boolean {
  return /^01[3-9]\d{8}$/.test(normalizeBDPhone(phone));
}

export function formatCurrency(amount: number, symbol = '৳'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    const formatted = new Intl.NumberFormat('en-IN', {
      maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
      minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    }).format(safe);
    return `${symbol}${formatted}`;
  } catch {
    return `${symbol}${safe.toFixed(0)}`;
  }
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function nowIsoUtc(): string {
  return new Date().toISOString();
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function buildTenantId(baseUrl: string, serverStoreId: number): string {
  const normalized = normalizeBaseUrl(baseUrl)
    .replace(/^https?:\/\//i, '')
    .toLowerCase();
  return `${normalized}::${serverStoreId}`;
}
