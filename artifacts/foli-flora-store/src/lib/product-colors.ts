import type { Locale } from '@/lib/locale';

export const PRODUCT_COLORS = [
  { id: 'red', hex: '#c6283d', labels: { en: 'Red', fr: 'Rouge', ar: 'أحمر' } },
  { id: 'pink', hex: '#e987a6', labels: { en: 'Pink', fr: 'Rose', ar: 'وردي' } },
  { id: 'white', hex: '#f8f4ec', labels: { en: 'White', fr: 'Blanc', ar: 'أبيض' } },
  { id: 'yellow', hex: '#e6ba3b', labels: { en: 'Yellow', fr: 'Jaune', ar: 'أصفر' } },
  { id: 'orange', hex: '#e47b3c', labels: { en: 'Orange', fr: 'Orange', ar: 'برتقالي' } },
  { id: 'purple', hex: '#8057a4', labels: { en: 'Purple', fr: 'Violet', ar: 'بنفسجي' } },
  { id: 'blue', hex: '#4c79ae', labels: { en: 'Blue', fr: 'Bleu', ar: 'أزرق' } },
  { id: 'green', hex: '#557d53', labels: { en: 'Green', fr: 'Vert', ar: 'أخضر' } },
  { id: 'black', hex: '#292523', labels: { en: 'Black', fr: 'Noir', ar: 'أسود' } },
] as const;

export type ProductColorId = string;

export function getProductColor(color: string) {
  const preset = PRODUCT_COLORS.find((option) => option.id === color);
  if (preset) return preset;

  const custom = color.match(/^custom:([^:]+):([0-9a-f]{6})$/i);
  if (!custom) return undefined;
  let name: string;
  try {
    name = decodeURIComponent(custom[1]);
  } catch {
    return undefined;
  }
  return {
    id: color,
    hex: `#${custom[2]}`,
    labels: { en: name, fr: name, ar: name },
  };
}

export function createCustomProductColor(name: string, hex: string): ProductColorId {
  return `custom:${encodeURIComponent(name.trim())}:${hex.replace(/^#/, '').toLowerCase()}`;
}

export function productColorLabel(color: ProductColorId, locale: Locale) {
  return getProductColor(color)?.labels[locale] ?? color;
}
