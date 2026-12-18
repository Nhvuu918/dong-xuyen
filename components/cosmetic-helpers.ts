import type { CSSProperties } from 'react';

export type CosmeticMetadata = Record<string, unknown> | null | undefined;

const SAFE_HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Returns a validated hex color string from cosmetic metadata, or null if absent/unsafe.
 */
export function safeCosmeticColor(metadata: CosmeticMetadata, key = 'accent'): string | null {
 if (!metadata || typeof metadata !== 'object') return null;
 const raw = metadata[key];
 if (typeof raw !== 'string') return null;
 const trimmed = raw.trim();
 return SAFE_HEX_COLOR.test(trimmed) ? trimmed : null;
}

/**
 * Returns an inline CSS variable style object for a cosmetic accent color when valid.
 */
export function cosmeticAccentStyle(metadata: CosmeticMetadata): CSSProperties | undefined {
 const accent = safeCosmeticColor(metadata, 'accent') ?? safeCosmeticColor(metadata, 'color');
 if (!accent) return undefined;
 return { '--dx-cosmetic-accent': accent } as CSSProperties;
}

/**
 * Maps internal store product_type values to user-facing Vietnamese labels.
 */
export function cosmeticTypeLabel(productType: string | null | undefined): string {
 switch (productType) {
  case 'profile_frame':
   return 'Khung hồ sơ';
  case 'profile_theme':
   return 'Chủ đề hồ sơ';
  case 'badge':
   return 'Huy hiệu';
  case 'sticker_pack':
   return 'Bộ sticker';
  case 'gift':
   return 'Quà tặng số';
  default:
   return 'Vật phẩm';
 }
}

/**
 * Returns a short decorative glyph from cosmetic metadata when present, otherwise a tasteful default.
 */
export function cosmeticGlyph(metadata: CosmeticMetadata, productType?: string | null): string {
 if (metadata && typeof metadata === 'object') {
  const icon = metadata.icon;
  if (typeof icon === 'string' && icon.trim().length > 0 && icon.trim().length <= 4) {
   return icon.trim();
  }
 }
 if (productType === 'profile_frame') return '❖';
 if (productType === 'profile_theme') return '◈';
 return '✿';
}
