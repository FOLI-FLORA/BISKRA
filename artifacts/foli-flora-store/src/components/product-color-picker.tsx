import { getProductColor, PRODUCT_COLORS, productColorLabel } from '@/lib/product-colors';
import type { ProductColorId } from '@/lib/product-colors';
import { useLocale } from '@/lib/locale';

export function ProductColorPicker({
  options,
  value,
  onChange,
}: {
  options: readonly ProductColorId[];
  value: ProductColorId | null;
  onChange: (color: ProductColorId) => void;
}) {
  const { t, locale } = useLocale();
  return <fieldset>
    <legend className="mono text-[9px] uppercase tracking-[.15em] text-[#594738]">{t('Color')}</legend>
    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
      {options.map((color) => {
        const option = getProductColor(color);
        if (!option) return null;
        return <button
        type="button"
        key={option.id}
        aria-pressed={value === option.id}
        aria-label={productColorLabel(option.id, locale)}
        onClick={() => onChange(option.id)}
        className={`flex min-h-10 items-center gap-2 border px-2 py-2 text-left text-[10px] transition-colors ${value === option.id ? 'border-[#a94e36] bg-white' : 'border-[#c9b99e] bg-transparent hover:bg-white/60'}`}
      >
        <span className="h-4 w-4 shrink-0 rounded-full border border-black/15" style={{ backgroundColor: option.hex }} />
        <span>{option.labels[locale]}</span>
      </button>;
      })}
    </div>
    <p className="mt-2 text-[10px] text-[#806955]" role="status">
      {value ? productColorLabel(value, locale) : t('Select a color to continue')}
    </p>
  </fieldset>;
}

export function ProductColorBadge({ color }: { color: ProductColorId }) {
  const { locale } = useLocale();
  const option = getProductColor(color);
  if (!option) return null;
  return <span className="inline-flex items-center gap-2">
    <span className="inline-block h-3 w-3 rounded-full border border-black/15" style={{ backgroundColor: option.hex }} />
    {productColorLabel(color, locale)}
  </span>;
}

export function ProductColorOptionsSelector({
  value,
  onChange,
}: {
  value: ProductColorId[];
  onChange: (colors: ProductColorId[]) => void;
}) {
  const { t, locale } = useLocale();
  return <div className="border border-[#d8cbb9] bg-white/35 p-3" aria-label={t('Choose colors for this product')}>
    <p className="mono text-[8px] uppercase tracking-[.13em] text-[#594738]">{t('Choose colors for this product')}</p>
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {PRODUCT_COLORS.map((option) => {
        const selected = value.includes(option.id);
        return <button
          type="button"
          key={option.id}
          aria-pressed={selected}
          onClick={() => onChange(selected ? value.filter((color) => color !== option.id) : [...value, option.id])}
          className={`flex min-h-10 items-center gap-2 border px-2 py-2 text-left text-[10px] transition-colors ${selected ? 'border-[#3a271b] bg-white shadow-sm' : 'border-[#d8cbb9] hover:bg-white/70'}`}
        >
          <span className="h-4 w-4 shrink-0 rounded-full border border-black/15" style={{ backgroundColor: option.hex }} />
          <span className="flex-1">{option.labels[locale]}</span>
          <span aria-hidden="true" className={`h-3 w-3 border ${selected ? 'border-[#3a271b] bg-[#3a271b]' : 'border-[#bbaa94]'}`} />
        </button>;
      })}
    </div>
    <p className="mt-2 text-[9px] leading-4 text-[#8a7663]" role="status">
      {t('Selected colors: {count}', { count: value.length })}
      {value.length === 0 && <span className="block">{t('Select at least one color to enable this option.')}</span>}
    </p>
  </div>;
}
