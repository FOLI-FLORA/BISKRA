import { useState } from 'react';
import { Plus } from 'lucide-react';
import { createCustomProductColor, getProductColor, PRODUCT_COLORS, productColorLabel } from '@/lib/product-colors';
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
  const [addingColor, setAddingColor] = useState(false);
  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#9b5b75');
  const addColor = () => {
    const name = newColorName.trim();
    if (!name || name.length > 30) return;
    const color = createCustomProductColor(name, newColorHex);
    if (!value.includes(color)) onChange([...value, color]);
    setNewColorName('');
    setAddingColor(false);
  };
  return <div className="border border-[#d8cbb9] bg-white/35 p-3" aria-label={t('Choose colors for this product')}>
    <p className="mono text-[8px] uppercase tracking-[.13em] text-[#594738]">{t('Choose colors for this product')}</p>
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {[...PRODUCT_COLORS, ...value.filter((color) => color.startsWith('custom:')).map((color) => getProductColor(color)).filter((color): color is NonNullable<typeof color> => Boolean(color))].map((option) => {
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
    {!addingColor ? <button type="button" onClick={() => setAddingColor(true)} className="admin-button mt-3 min-h-8 !px-3 !py-1.5 text-[10px]">
      <Plus size={13} /> {t('Add a new color')}
    </button> : <div className="mt-3 grid grid-cols-[1fr_auto_auto] items-end gap-2">
      <label className="min-w-0">
        <span className="admin-label">{t('Color name')}</span>
        <input autoFocus maxLength={30} className="admin-input" value={newColorName} onChange={(event) => setNewColorName(event.target.value)} placeholder={t('Example: Burgundy')} />
      </label>
      <label className="flex flex-col">
        <span className="admin-label">{t('Color')}</span>
        <input aria-label={t('Choose color value')} className="h-10 w-11 cursor-pointer border border-[#d8cbb9] bg-white p-1" type="color" value={newColorHex} onChange={(event) => setNewColorHex(event.target.value)} />
      </label>
      <button type="button" disabled={!newColorName.trim()} onClick={addColor} className="admin-button admin-button-primary min-h-10 !px-3 !py-2 text-[10px]">{t('Add')}</button>
      <button type="button" onClick={() => { setAddingColor(false); setNewColorName(''); }} className="col-span-3 justify-self-start text-[10px] text-[#776858] underline">{t('Cancel')}</button>
    </div>}
    <p className="mt-2 text-[9px] leading-4 text-[#8a7663]" role="status">
      {t('Selected colors: {count}', { count: value.length })}
      {value.length === 0 && <span className="block">{t('Select at least one color to enable this option.')}</span>}
    </p>
  </div>;
}
