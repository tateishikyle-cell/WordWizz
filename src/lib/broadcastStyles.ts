export type BroadcastFontSize = 'sm' | 'md' | 'lg' | 'xl';

export const BROADCAST_COLOR_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Crimson', hex: '#B91C1C' },
  { label: 'Evergreen', hex: '#2E6F40' },
  { label: 'Royal Blue', hex: '#2563EB' },
  { label: 'Amber Gold', hex: '#D97706' },
  { label: 'Violet', hex: '#6D28D9' },
  { label: 'Midnight', hex: '#1E293B' },
];

export const BROADCAST_FONT_SIZE_OPTIONS: Array<{
  value: BroadcastFontSize;
  label: string;
  bannerClass: string;
  cardClass: string;
}> = [
  { value: 'sm', label: 'Small', bannerClass: 'text-xs sm:text-sm', cardClass: 'text-xs' },
  { value: 'md', label: 'Medium', bannerClass: 'text-sm sm:text-base', cardClass: 'text-sm' },
  { value: 'lg', label: 'Large', bannerClass: 'text-base sm:text-lg font-bold', cardClass: 'text-base font-semibold' },
  { value: 'xl', label: 'Extra Large', bannerClass: 'text-lg sm:text-2xl font-extrabold', cardClass: 'text-lg font-bold' },
];

export const BROADCAST_DURATION_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 15, label: '15 seconds' },
  { value: 30, label: '30 seconds' },
  { value: 60, label: '1 minute' },
  { value: 300, label: '5 minutes' },
  { value: 900, label: '15 minutes' },
  { value: 3600, label: '1 hour' },
  { value: 0, label: 'Always (until deleted)' },
];

export function normalizeHexColor(color?: string): string {
  const raw = (color || '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(raw)) return raw;
  const preset = BROADCAST_COLOR_PRESETS.find(
    (p) => p.label.toLowerCase() === raw.toLowerCase()
  );
  return preset ? preset.hex : '#B91C1C';
}

export function isLightHexColor(hex: string): boolean {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 175;
}

export function getBroadcastFontClass(
  size?: BroadcastFontSize,
  variant: 'banner' | 'card' = 'banner'
): string {
  const found = BROADCAST_FONT_SIZE_OPTIONS.find((o) => o.value === size);
  const item = found || BROADCAST_FONT_SIZE_OPTIONS[1];
  return variant === 'banner' ? item.bannerClass : item.cardClass;
}

export function formatBroadcastRemaining(expiresAt?: number, durationSec?: number): string {
  if (!expiresAt || expiresAt <= 0 || !durationSec || durationSec <= 0) {
    return 'Always active';
  }
  const diffSec = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
  if (diffSec === 0) return 'Expired';
  if (diffSec < 60) return `${diffSec}s left`;
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    return secs > 0 ? `${mins}m ${secs}s left` : `${mins}m left`;
  }
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  return mins > 0 ? `${hrs}h ${mins}m left` : `${hrs}h left`;
}
