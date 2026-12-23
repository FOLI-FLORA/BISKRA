import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, ImagePlus, LoaderCircle, Plus, Save, Trash2, X } from 'lucide-react';
import {
  getGetAdminDashboardQueryKey,
  getGetStoreSettingsQueryKey,
  getListAdminCustomBouquetStemsQueryKey,
  getListCustomBouquetStemsQueryKey,
  getListStockMovementsQueryKey,
  useAdjustCustomBouquetStemStock,
  useGetStoreSettings,
  useListAdminCustomBouquetStems,
  useRequestBouquetBuilderImageUpload,
  useUpdateCustomBouquetStem,
  useUpdateBouquetBuilderSettings,
} from '@workspace/api-client-react';
import type {
  AdminCustomBouquetStem,
  BouquetBuilderCopy,
  BouquetBuilderImageUploadInput,
  BouquetBuilderSettings,
  BouquetWrappingOption,
  CustomBouquetStemUpdate,
  UploadUrl,
} from '@workspace/api-client-react';
import { Link } from 'wouter';

const sizeLabels = { small: 'صغير', medium: 'متوسط', large: 'كبير' } as const;
const copyLabels: Record<keyof BouquetBuilderCopy, string> = {
  title: 'عنوان المُنسّق',
  wrappingHeading: 'عنوان التغليف',
  sizeHeading: 'عنوان اختيار الحجم',
  modeHeading: 'عنوان طريقة التنسيق',
  stemsHeading: 'عنوان اختيار السيقان',
  pickModeLabel: 'خيار اختيار السيقان',
  floristModeLabel: 'خيار تنسيق البائع',
  floristInstructions: 'تعليمات تنسيق البائع',
  suggestButton: 'زر اقتراح باقة',
  resetButton: 'زر البدء من جديد',
  notesHeading: 'عنوان الملاحظات',
  optionalLabel: 'علامة اختياري',
  notePlaceholder: 'مكان كتابة الملاحظة',
  deliveryHint: 'معلومة الاستلام والتوصيل',
  flowersAllLabel: 'تصنيف جميع الورود',
  rosesLabel: 'تصنيف الورد',
  carnationsLabel: 'تصنيف القرنفل',
  chrysanthemumsLabel: 'تصنيف الأقحوان',
  otherFlowersLabel: 'تصنيف أزهار أخرى',
  hintAddMore: 'رسالة عدد السيقان الناقص',
  hintMaxReached: 'رسالة بلوغ الحد الأقصى',
  hintReady: 'رسالة اكتمال الباقة',
  checkoutButton: 'زر إتمام الطلب',
  checkoutTitle: 'عنوان نموذج الطلب',
  namePlaceholder: 'حقل الاسم',
  phonePlaceholder: 'حقل الهاتف',
  pickupLabel: 'خيار الاستلام من المتجر',
  deliveryLabel: 'خيار التوصيل',
  addressPlaceholder: 'حقل العنوان',
  dateLabel: 'وصف تاريخ الاستلام',
  sendOrderLabel: 'زر إرسال الطلب',
  backLabel: 'زر الرجوع',
  invalidFormMessage: 'رسالة الحقول الناقصة',
  submittingMessage: 'رسالة إرسال الطلب',
  orderSuccessMessage: 'رسالة نجاح الطلب',
  unavailableMessage: 'رسالة عدم توفر الورد',
  genericErrorMessage: 'رسالة تعذر إتمام الطلب',
};
const copyMaxLengths: Record<keyof BouquetBuilderCopy, number> = {
  title: 120,
  wrappingHeading: 80,
  sizeHeading: 80,
  modeHeading: 80,
  stemsHeading: 80,
  pickModeLabel: 80,
  floristModeLabel: 80,
  floristInstructions: 400,
  suggestButton: 80,
  resetButton: 80,
  notesHeading: 80,
  optionalLabel: 40,
  notePlaceholder: 300,
  deliveryHint: 300,
  flowersAllLabel: 40,
  rosesLabel: 40,
  carnationsLabel: 40,
  chrysanthemumsLabel: 40,
  otherFlowersLabel: 40,
  hintAddMore: 160,
  hintMaxReached: 160,
  hintReady: 160,
  checkoutButton: 80,
  checkoutTitle: 80,
  namePlaceholder: 80,
  phonePlaceholder: 80,
  pickupLabel: 80,
  deliveryLabel: 80,
  addressPlaceholder: 120,
  dateLabel: 80,
  sendOrderLabel: 80,
  backLabel: 80,
  invalidFormMessage: 300,
  submittingMessage: 160,
  orderSuccessMessage: 160,
  unavailableMessage: 300,
  genericErrorMessage: 300,
};

const copyGroups: { title: string; fields: Array<{ key: keyof BouquetBuilderCopy; multiline?: boolean }> }[] = [
  { title: 'العناوين والأزرار', fields: [
    { key: 'title' }, { key: 'wrappingHeading' }, { key: 'sizeHeading' }, { key: 'modeHeading' },
    { key: 'stemsHeading' }, { key: 'pickModeLabel' }, { key: 'floristModeLabel' },
    { key: 'suggestButton' }, { key: 'resetButton' }, { key: 'checkoutButton' },
    { key: 'checkoutTitle' }, { key: 'sendOrderLabel' }, { key: 'backLabel' },
  ] },
  { title: 'التعليمات والتصنيفات', fields: [
    { key: 'floristInstructions', multiline: true }, { key: 'notesHeading' }, { key: 'optionalLabel' },
    { key: 'notePlaceholder' }, { key: 'deliveryHint', multiline: true }, { key: 'flowersAllLabel' },
    { key: 'rosesLabel' }, { key: 'carnationsLabel' }, { key: 'chrysanthemumsLabel' },
    { key: 'otherFlowersLabel' }, { key: 'hintAddMore' }, { key: 'hintMaxReached' }, { key: 'hintReady' },
  ] },
  { title: 'نموذج الطلب والرسائل', fields: [
    { key: 'namePlaceholder' }, { key: 'phonePlaceholder' }, { key: 'pickupLabel' },
    { key: 'deliveryLabel' }, { key: 'addressPlaceholder' }, { key: 'dateLabel' },
    { key: 'invalidFormMessage', multiline: true }, { key: 'submittingMessage' },
    { key: 'orderSuccessMessage' }, { key: 'unavailableMessage', multiline: true },
    { key: 'genericErrorMessage', multiline: true },
  ] },
];

type StemDraft = Pick<AdminCustomBouquetStem, 'name' | 'variety' | 'category' | 'unitPriceDzd' | 'color' | 'stockOnHand'>;

function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="admin-label">{children}</span>;
}

export function AdminBouquetBuilderPage() {
  const client = useQueryClient();
  const settingsQuery = useGetStoreSettings();
  const stemsQuery = useListAdminCustomBouquetStems();
  const saveSettings = useUpdateBouquetBuilderSettings();
  const requestImageUpload = useRequestBouquetBuilderImageUpload();
  const updateStem = useUpdateCustomBouquetStem();
  const adjustStock = useAdjustCustomBouquetStemStock();
  const [uploading, setUploading] = useState(false);
  const [savingStemId, setSavingStemId] = useState<string | null>(null);
  const [stemDrafts, setStemDrafts] = useState<Record<string, StemDraft>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const form = useForm<BouquetBuilderSettings>({
    defaultValues: settingsQuery.data?.bouquetBuilder,
  });
  const wrappingOptions = form.watch('wrappingOptions') ?? [];
  const enabledStemIds = form.watch('enabledStemIds') ?? [];
  const floristMixStemIds = form.watch('floristMixStemIds') ?? [];
  const flowerImages = form.watch('flowerImages') ?? {};
  const configured = settingsQuery.data?.bouquetBuilder;

  useEffect(() => {
    if (configured && !form.formState.isDirty) form.reset(configured);
  }, [configured, form.formState.isDirty, form.reset]);

  useEffect(() => {
    if (!stemsQuery.data) return;
    setStemDrafts((current) => Object.fromEntries(stemsQuery.data.map((stem) => [
      stem.id,
      current[stem.id] ?? {
        name: stem.name,
        variety: stem.variety,
        category: stem.category,
        unitPriceDzd: stem.unitPriceDzd,
        color: stem.color,
        stockOnHand: stem.stockOnHand,
      },
    ])));
  }, [stemsQuery.data]);

  async function uploadImage(file: File, purpose: BouquetBuilderImageUploadInput['purpose']): Promise<string> {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('اختر صورة بصيغة JPG أو PNG أو WebP.');
    }
    if (file.size > 10 * 1024 * 1024) throw new Error('يجب ألا يتجاوز حجم الصورة 10 ميغابايت.');
    const input: BouquetBuilderImageUploadInput = {
      name: file.name,
      size: file.size,
      contentType: file.type as BouquetBuilderImageUploadInput['contentType'],
      purpose,
    };
    const signed = await requestImageUpload.mutateAsync({ data: input }) as UploadUrl;
    const payload = await uploadImageToCloudinary(signed, file);
    if (!payload) throw new Error('لم يُرجع Cloudinary عنوان الصورة.');
    return signed.imageUrl;
  }

  async function uploadFlowerImages(stemId: string, files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      for (const file of Array.from(files)) {
        const current = form.getValues('flowerImages')?.[stemId] ?? [];
        if (current.length >= 6) throw new Error('يمكن حفظ 6 صور كحد أقصى لكل نوع ورد.');
        const imageUrl = await uploadImage(file, 'flower');
        const latest = form.getValues('flowerImages') ?? {};
        form.setValue('flowerImages', { ...latest, [stemId]: [...(latest[stemId] ?? []), imageUrl] }, { shouldDirty: true, shouldValidate: true });
      }
      setNotice('تم رفع الصور إلى Cloudinary. احفظ الإعدادات لتطبيقها.');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'تعذر رفع الصورة.');
    } finally {
      setUploading(false);
    }
  }

  async function uploadWrappingImage(index: number, file?: File) {
    if (!file) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const imageUrl = await uploadImage(file, 'wrapping');
      const options = form.getValues('wrappingOptions') ?? [];
      setWraps(options.map((option, optionIndex) => optionIndex === index ? { ...option, imageUrl } : option));
      setNotice('تم رفع صورة التغليف إلى Cloudinary. احفظ الإعدادات لتطبيقها.');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'تعذر رفع الصورة.');
    } finally {
      setUploading(false);
    }
  }

  async function uploadFoliageImage(file?: File) {
    if (!file) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const imageUrl = await uploadImage(file, 'foliage');
      form.setValue('foliageImageUrl', imageUrl, { shouldDirty: true, shouldValidate: true });
      setNotice('تم رفع صورة أوراق الزينة إلى Cloudinary. احفظ الإعدادات لتطبيقها.');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'تعذر رفع الصورة.');
    } finally {
      setUploading(false);
    }
  }

  function setWraps(options: BouquetWrappingOption[]) {
    form.setValue('wrappingOptions', options, { shouldDirty: true, shouldValidate: true });
  }

  function updateWrap(index: number, patch: Partial<BouquetWrappingOption>) {
    setWraps(wrappingOptions.map((option, optionIndex) => optionIndex === index ? { ...option, ...patch } : option));
  }

  function toggleStem(stemId: string, enabled: boolean) {
    const nextEnabled = enabled
      ? [...new Set([...enabledStemIds, stemId])]
      : enabledStemIds.filter((id) => id !== stemId);
    if (nextEnabled.length === 0) {
      setError('أبقِ نوع ورد واحدًا على الأقل متاحًا في المُنسّق.');
      return;
    }
    form.setValue('enabledStemIds', nextEnabled, { shouldDirty: true, shouldValidate: true });
    if (!enabled && floristMixStemIds.includes(stemId)) {
      const nextMix = floristMixStemIds.filter((id) => id !== stemId);
      if (nextMix.length === 0) nextMix.push(nextEnabled[0]);
      form.setValue('floristMixStemIds', nextMix, { shouldDirty: true, shouldValidate: true });
    }
    setError('');
  }

  function toggleMixStem(stemId: string, included: boolean) {
    if (included && !enabledStemIds.includes(stemId)) toggleStem(stemId, true);
    const current = form.getValues('floristMixStemIds') ?? [];
    const next = included ? [...new Set([...current, stemId])] : current.filter((id) => id !== stemId);
    if (next.length === 0) {
      setError('اختر نوع ورد واحدًا على الأقل لتركيبة بائع الزهور.');
      return;
    }
    form.setValue('floristMixStemIds', next, { shouldDirty: true, shouldValidate: true });
    setError('');
  }

  async function save(values: BouquetBuilderSettings) {
    setError('');
    setNotice('');
    try {
      const result = await saveSettings.mutateAsync({ data: values });
      client.setQueryData(getGetStoreSettingsQueryKey(), (current: typeof settingsQuery.data) =>
        current ? { ...current, bouquetBuilder: result } : current);
      form.reset(result);
      setNotice('تم حفظ إعدادات مُنسّق الباقة.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذر حفظ الإعدادات.');
    }
  }

  async function saveStemDetails(stem: AdminCustomBouquetStem) {
    const draft = stemDrafts[stem.id];
    if (!draft) return;
    if (!Number.isInteger(draft.stockOnHand) || draft.stockOnHand < stem.reservedStock) {
      setError(`مخزون ${stem.name} لا يمكن أن يقل عن ${stem.reservedStock} ساقًا محجوزة للطلبات.`);
      return;
    }
    setSavingStemId(stem.id);
    setError('');
    setNotice('');
    try {
      const changes: CustomBouquetStemUpdate = {
        name: draft.name.trim(),
        variety: draft.variety.trim(),
        category: draft.category,
        unitPriceDzd: Number(draft.unitPriceDzd),
        color: draft.color,
      };
      await updateStem.mutateAsync({ id: stem.id, data: changes });
      if (draft.stockOnHand !== stem.stockOnHand) {
        await adjustStock.mutateAsync({ id: stem.id, data: { stockOnHand: draft.stockOnHand } });
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: getListAdminCustomBouquetStemsQueryKey() }),
        client.invalidateQueries({ queryKey: getListCustomBouquetStemsQueryKey() }),
        client.invalidateQueries({ queryKey: getListStockMovementsQueryKey() }),
        client.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }),
      ]);
      setNotice(`تم حفظ بيانات ${draft.name}.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذر حفظ بيانات الورد.');
    } finally {
      setSavingStemId(null);
    }
  }

  if (settingsQuery.isError || stemsQuery.isError) {
    return <div className="admin-panel p-6"><h1 className="serif text-3xl">تعذر تحميل إعدادات مُنسّق الباقة</h1><p className="mt-2 text-sm text-[#8b6b58]">{String(settingsQuery.error ?? stemsQuery.error)}</p><button type="button" className="admin-button mt-4" onClick={() => { void settingsQuery.refetch(); void stemsQuery.refetch(); }}>إعادة المحاولة</button></div>;
  }
  if (settingsQuery.isLoading || stemsQuery.isLoading || !configured) {
    return <div className="admin-panel p-6"><div className="admin-kicker">مُنسّق الباقة</div><p className="mt-3 text-sm">جارٍ تحميل إعدادات مُنسّق الباقة…</p></div>;
  }

  const stems = stemsQuery.data ?? [];
  return <div className="reveal space-y-5">
    <header className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="admin-kicker mb-2">إعدادات ومحتوى المتجر</p><h1 className="serif text-4xl leading-none tracking-tight sm:text-5xl">مُنسّق الباقة</h1><p className="mt-3 max-w-2xl text-xs leading-5 text-[#847363]">عدّل الأسعار والأصناف والصور والنصوص التي تظهر للزبائن، من دون تغيير ترتيب المُنسّق أو تصميمه.</p></div>
      <Link className="admin-button" href="/admin/inventory">إدارة أسعار الورد والمخزون <ArrowUpRight size={14} /></Link>
    </header>
    <form className="space-y-5" onSubmit={form.handleSubmit(save)}>
      <section className="admin-panel p-5 sm:p-7">
        <p className="admin-kicker">التشغيل والاختيارات الافتراضية</p>
        <h2 className="serif mt-1 text-2xl">الإعدادات العامة</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <label className="flex items-center gap-3 border border-[#e2d7c8] bg-[#fbf8f2] p-4">
            <input data-testid="bouquet-builder-enabled" type="checkbox" checked={form.watch('enabled')} onChange={(event) => form.setValue('enabled', event.target.checked, { shouldDirty: true })} />
            <span><b className="block text-sm">إظهار مُنسّق الباقة</b><small className="text-[10px] text-[#887767]">إيقافه يمنع تقديم طلبات الباقات المخصصة.</small></span>
          </label>
          <label><FieldLabel>طريقة التنسيق الافتراضية</FieldLabel><select data-testid="bouquet-builder-default-mode" className="admin-input" {...form.register('defaultMode')}><option value="pick">أختار السيقان بنفسي</option><option value="florist">تنسيق بائع الزهور</option></select></label>
          <label><FieldLabel>الحجم الافتراضي</FieldLabel><select data-testid="bouquet-builder-default-size" className="admin-input" {...form.register('defaultSize')}>{Object.entries(sizeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>
      </section>

      <section className="admin-panel p-5 sm:p-7">
        <p className="admin-kicker">النطاق والأسعار</p><h2 className="serif mt-1 text-2xl">أحجام الباقة والتغليف</h2>
        <div className="mt-6 grid gap-4 lg:grid-cols-3">{(['small', 'medium', 'large'] as const).map((size) => <div key={size} className="space-y-4 border border-[#e2d7c8] bg-[#fbf8f2] p-4">
          <h3 className="serif text-xl">{sizeLabels[size]}</h3>
          <label><FieldLabel>الاسم الظاهر للزبون</FieldLabel><input data-testid={`bouquet-size-${size}-label`} className="admin-input" maxLength={40} {...form.register(`sizes.${size}.label`)} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label><FieldLabel>أقل عدد سيقان</FieldLabel><input data-testid={`bouquet-size-${size}-min`} className="admin-input" type="number" min="1" max="21" {...form.register(`sizes.${size}.min`, { valueAsNumber: true })} /></label>
            <label><FieldLabel>أكبر عدد سيقان</FieldLabel><input data-testid={`bouquet-size-${size}-max`} className="admin-input" type="number" min="1" max="21" {...form.register(`sizes.${size}.max`, { valueAsNumber: true })} /></label>
          </div>
          <label><FieldLabel>سعر التغليف بالدينار</FieldLabel><input data-testid={`bouquet-size-${size}-fee`} className="admin-input" type="number" min="0" step="1" {...form.register(`sizes.${size}.wrappingFeeDzd`, { valueAsNumber: true })} /></label>
        </div>)}</div>
      </section>

      <section className="admin-panel p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="admin-kicker">مظهر الباقة النهائي</p><h2 className="serif mt-1 text-2xl">خيارات التغليف</h2></div><button data-testid="add-wrapping-option" type="button" className="admin-button" disabled={wrappingOptions.length >= 8} onClick={() => setWraps([...wrappingOptions, { id: `wrap-${Date.now()}`, label: 'تغليف جديد', color: '#f4a7c0', imageUrl: null, isActive: true }])}><Plus size={14} /> إضافة تغليف</button></div>
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{wrappingOptions.map((option, index) => <article key={`${option.id}-${index}`} className="space-y-3 border border-[#e2d7c8] bg-[#fbf8f2] p-4">
          <div className="flex items-center justify-between gap-3"><label className="flex items-center gap-2 text-xs"><input data-testid={`wrapping-${index}-active`} type="checkbox" checked={option.isActive} onChange={(event) => updateWrap(index, { isActive: event.target.checked })} />متاح للزبائن</label><button data-testid={`wrapping-${index}-delete`} className="admin-button text-[#a94e36]" type="button" disabled={wrappingOptions.length <= 1} onClick={() => setWraps(wrappingOptions.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={13} /> حذف</button></div>
          {option.imageUrl && <img src={option.imageUrl} alt={`معاينة ${option.label}`} className="aspect-[4/3] w-full bg-white object-contain" />}
          <div className="grid grid-cols-[1fr_auto] gap-3"><label><FieldLabel>الاسم الظاهر</FieldLabel><input data-testid={`wrapping-${index}-label`} className="admin-input" maxLength={80} value={option.label} onChange={(event) => updateWrap(index, { label: event.target.value })} /></label><label><FieldLabel>اللون</FieldLabel><input data-testid={`wrapping-${index}-color`} className="h-10 w-12 cursor-pointer border border-[#e2d7c8] bg-white p-1" type="color" value={option.color} onChange={(event) => updateWrap(index, { color: event.target.value })} /></label></div>
          <label><FieldLabel>المعرّف الداخلي</FieldLabel><input data-testid={`wrapping-${index}-id`} className="admin-input" pattern="[a-z0-9-]{1,40}" maxLength={40} value={option.id} onChange={(event) => updateWrap(index, { id: event.target.value })} /></label>
          <label className="admin-button flex w-full cursor-pointer justify-center"><input data-testid={`wrapping-${index}-image`} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => { void uploadWrappingImage(index, event.target.files?.[0]); event.currentTarget.value = ''; }} /><ImagePlus size={14} />{uploading ? 'جارٍ رفع الصورة…' : option.imageUrl ? 'تغيير صورة التغليف' : 'رفع صورة التغليف'}</label>
          {option.imageUrl && <button data-testid={`wrapping-${index}-remove-image`} type="button" className="admin-button w-full justify-center text-[#a94e36]" onClick={() => updateWrap(index, { imageUrl: null })}><X size={13} /> حذف الصورة</button>}
        </article>)}</div>
      </section>

      <section className="admin-panel p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="admin-kicker">الأصناف والصور</p><h2 className="serif mt-1 text-2xl">الورود الظاهرة في المُنسّق</h2></div><span className="text-[10px] text-[#887767]">تُرفع كل الصور إلى Cloudinary.</span></div>
        <div className="mt-5 flex flex-wrap items-center gap-4 border-b border-[#e7ddcf] pb-5">
          {form.watch('foliageImageUrl') && <img src={form.watch('foliageImageUrl') ?? undefined} alt="معاينة أوراق الزينة" className="h-20 w-20 border border-[#e2d7c8] bg-white object-contain" />}
          <div><p className="text-xs font-medium">صورة أوراق الزينة في الباقة</p><div className="mt-2 flex flex-wrap gap-2">
            <label className="admin-button cursor-pointer"><input data-testid="foliage-image-upload" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => { void uploadFoliageImage(event.target.files?.[0]); event.currentTarget.value = ''; }} /><ImagePlus size={13} />{uploading ? 'جارٍ الرفع…' : 'تغيير الصورة'}</label>
            {form.watch('foliageImageUrl') && <button data-testid="foliage-image-remove" type="button" className="admin-button text-[#a94e36]" onClick={() => form.setValue('foliageImageUrl', null, { shouldDirty: true, shouldValidate: true })}><X size={13} />حذف الصورة</button>}
          </div></div>
        </div>
        <label className="mt-5 block max-w-xs"><FieldLabel>سعر تركيبة بائع الزهور لكل ساق</FieldLabel><input data-testid="florist-mix-unit-price" className="admin-input" type="number" min="0" step="1" {...form.register('floristMixUnitPriceDzd', { valueAsNumber: true })} /></label>
        {stems.length === 0 ? <p className="mt-5 text-sm">لا توجد أصناف ورد لإضافتها. أضف الأصناف من <Link className="text-[#a94e36] underline" href="/admin/inventory">إدارة المخزون</Link>.</p>
          : <div className="mt-6 divide-y divide-[#e7ddcf] border-y border-[#e7ddcf]">{stems.map((stem) => {
            const images = flowerImages[stem.id] ?? [];
            const enabled = enabledStemIds.includes(stem.id);
            const inMix = floristMixStemIds.includes(stem.id);
            const draft = stemDrafts[stem.id] ?? { name: stem.name, variety: stem.variety, category: stem.category, unitPriceDzd: stem.unitPriceDzd, color: stem.color, stockOnHand: stem.stockOnHand };
            return <article key={stem.id} className="grid gap-4 py-4 lg:grid-cols-[minmax(180px,1fr)_auto_auto_minmax(260px,1.2fr)] lg:items-center">
              <div><h3 className="text-sm font-medium">{draft.name} · {draft.variety}</h3><p className="mt-1 text-[10px] text-[#887767]">{draft.unitPriceDzd} دج / ساق · المتوفر {stem.availableStock}</p>
                <details className="mt-3"><summary className="cursor-pointer text-[10px] text-[#a94e36]">تعديل الاسم والسعر والمخزون</summary>
                  <div className="mt-3 space-y-3 border border-[#e2d7c8] bg-[#fbf8f2] p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label><FieldLabel>اسم الزهرة</FieldLabel><input data-testid={`stem-${stem.id}-name`} className="admin-input" maxLength={120} value={draft.name} onChange={(event) => setStemDrafts((current) => ({ ...current, [stem.id]: { ...draft, name: event.target.value } }))} /></label>
                      <label><FieldLabel>اللون أو التنوع</FieldLabel><input data-testid={`stem-${stem.id}-variety`} className="admin-input" maxLength={120} value={draft.variety} onChange={(event) => setStemDrafts((current) => ({ ...current, [stem.id]: { ...draft, variety: event.target.value } }))} /></label>
                      <label><FieldLabel>الفئة</FieldLabel><select data-testid={`stem-${stem.id}-category`} className="admin-input" value={draft.category} onChange={(event) => setStemDrafts((current) => ({ ...current, [stem.id]: { ...draft, category: event.target.value as StemDraft['category'] } }))}><option value="rose">ورد</option><option value="carnation">قرنفل</option><option value="chrysanthemum">أقحوان</option><option value="other">أخرى</option></select></label>
                      <label><FieldLabel>السعر لكل ساق</FieldLabel><input data-testid={`stem-${stem.id}-price`} className="admin-input" type="number" min="0" step="1" value={draft.unitPriceDzd} onChange={(event) => setStemDrafts((current) => ({ ...current, [stem.id]: { ...draft, unitPriceDzd: Number(event.target.value) } }))} /></label>
                      <label><FieldLabel>المخزون المتوفر</FieldLabel><input data-testid={`stem-${stem.id}-stock`} className="admin-input" type="number" min={stem.reservedStock} step="1" value={draft.stockOnHand} onChange={(event) => setStemDrafts((current) => ({ ...current, [stem.id]: { ...draft, stockOnHand: Number(event.target.value) } }))} /><small className="mt-1 block text-[9px] text-[#887767]">محجوز للطلبات: {stem.reservedStock}</small></label>
                      <label><FieldLabel>لون العلامة</FieldLabel><input data-testid={`stem-${stem.id}-color`} className="h-10 w-12 cursor-pointer border border-[#e2d7c8] bg-white p-1" type="color" value={draft.color} onChange={(event) => setStemDrafts((current) => ({ ...current, [stem.id]: { ...draft, color: event.target.value } }))} /></label>
                    </div>
                    <button data-testid={`stem-${stem.id}-save-details`} type="button" className="admin-button" disabled={savingStemId === stem.id} onClick={() => void saveStemDetails(stem)}>{savingStemId === stem.id ? <LoaderCircle className="animate-spin" size={13} /> : <Save size={13} />} حفظ بيانات الزهرة</button>
                  </div>
                </details>
              </div>
              <label className="flex items-center gap-2 text-xs"><input data-testid={`stem-${stem.id}-enabled`} type="checkbox" checked={enabled} onChange={(event) => toggleStem(stem.id, event.target.checked)} />إظهار في الباقة</label>
              <label className="flex items-center gap-2 text-xs"><input data-testid={`stem-${stem.id}-mix`} type="checkbox" checked={inMix} onChange={(event) => toggleMixStem(stem.id, event.target.checked)} />ضمن مزيج البائع</label>
              <div className="flex flex-wrap items-center gap-2">
                {images.map((image, imageIndex) => <div key={`${image}-${imageIndex}`} className="relative h-14 w-14 border border-[#e2d7c8] bg-white"><img src={image} alt={`${stem.name} ${imageIndex + 1}`} className="h-full w-full object-cover" /><button data-testid={`stem-${stem.id}-image-${imageIndex}-delete`} aria-label={`حذف صورة ${stem.name} ${imageIndex + 1}`} type="button" className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#34271f] text-white" onClick={() => form.setValue('flowerImages', { ...form.getValues('flowerImages'), [stem.id]: images.filter((_, index) => index !== imageIndex) }, { shouldDirty: true })}><X size={11} /></button></div>)}
                <label className="admin-button cursor-pointer"><input data-testid={`stem-${stem.id}-upload`} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading || images.length >= 6} onChange={(event) => { void uploadFlowerImages(stem.id, event.target.files); event.currentTarget.value = ''; }} /><ImagePlus size={13} />{uploading ? 'جارٍ الرفع…' : 'إضافة صورة'}</label>
              </div>
            </article>;
          })}</div>}
      </section>

      {copyGroups.map((group) => <section key={group.title} className="admin-panel p-5 sm:p-7">
        <p className="admin-kicker">محتوى الزبون</p><h2 className="serif mt-1 text-2xl">{group.title}</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">{group.fields.map(({ key, multiline }) => <label key={key} className={multiline ? 'md:col-span-2' : ''}><FieldLabel>{copyLabels[key]}</FieldLabel>{multiline
          ? <textarea data-testid={`bouquet-copy-${key}`} rows={2} maxLength={copyMaxLengths[key]} className="admin-input resize-y" {...form.register(`copy.${key}`)} />
          : <input data-testid={`bouquet-copy-${key}`} className="admin-input" maxLength={copyMaxLengths[key]} {...form.register(`copy.${key}`)} />}</label>)}</div>
        {group.fields.some(({ key }) => key === 'orderSuccessMessage') && <p className="mt-3 text-[10px] text-[#887767]">استخدم {`{orderNumber}`} داخل رسالة النجاح لإظهار رقم الطلب.</p>}
      </section>)}

      {(error || notice) && <p role={error ? 'alert' : 'status'} className={`admin-panel px-4 py-3 text-sm ${error ? 'text-[#a94e36]' : 'text-[#55765f]'}`}>{error || notice}</p>}
      <div className="sticky bottom-3 z-10 flex justify-end border border-[#e2d7c8] bg-[#f8f4ec]/95 p-3 shadow-lg backdrop-blur">
        <button data-testid="save-bouquet-builder-settings" type="submit" disabled={!form.formState.isDirty || saveSettings.isPending || uploading} className="admin-button admin-button-primary min-w-40 justify-center disabled:opacity-50">
          {saveSettings.isPending ? <LoaderCircle className="animate-spin" size={14} /> : <Save size={14} />} {saveSettings.isPending ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}
        </button>
      </div>
    </form>
  </div>;
}

async function uploadImageToCloudinary(signed: UploadUrl, file: File): Promise<boolean> {
  if (!signed.uploadParameters) throw new Error('Cloudinary لم يرجع بيانات توقيع الرفع.');
  const body = new FormData();
  body.append('file', file);
  for (const [key, value] of Object.entries(signed.uploadParameters)) body.append(key, String(value));
  const response = await fetch(signed.uploadURL, { method: 'POST', body });
  const result = await response.json() as { secure_url?: unknown; error?: { message?: string } };
  if (!response.ok || typeof result.secure_url !== 'string') {
    throw new Error(result.error?.message || 'تعذر رفع الصورة إلى Cloudinary.');
  }
  return true;
}
