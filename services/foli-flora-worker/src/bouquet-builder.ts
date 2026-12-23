import type { BouquetBuilderSettings } from "@workspace/api-zod";

const flowerImageBase = "https://res.cloudinary.com/xwkdk7kd/image/upload/c_limit,w_300/f_webp/q_auto/foli-flora/bouquet-builder";
const wrappingImageBase = "https://res.cloudinary.com/xwkdk7kd/image/upload/c_limit,w_900/f_webp/q_auto/foli-flora/bouquet-builder";

const flowerPhotos: Record<string, string[]> = {
  "rose-red": ["rose-red-01.webp", "rose-red-02.webp", "rose-red-03.webp", "rose-red-04.webp", "rose-red-05.webp"],
  "rose-white": ["rose-white-01.webp", "rose-white-02.webp", "rose-white-03.webp", "rose-white-04.webp", "rose-white-05.webp"],
  "spray-rose-red": ["spray-rose-red-01.webp", "spray-rose-red-02.webp", "spray-rose-red-03.webp"],
  "rose-pink": ["rose-pink-01.webp", "rose-pink-02.webp", "rose-pink-03.webp"],
  "rose-pale": ["rose-pale-01.webp", "rose-pale-02.webp"],
  "spray-rose-pale": ["spray-rose-pale-01.webp", "spray-rose-pale-02.webp"],
  "spray-rose-dusty": ["spray-rose-dusty-01.webp", "spray-rose-dusty-02.webp"],
  "chrysanthemum-white": ["chrysanthemum-white-01.webp", "chrysanthemum-white-02.webp"],
  "chrysanthemum-magenta": ["chrysanthemum-magenta-01.webp", "chrysanthemum-magenta-02.webp"],
  "carnation-white-violet": ["carnation-white-violet-01.webp", "carnation-white-violet-02.webp"],
  "carnation-white": ["carnation-white-01.webp", "carnation-white-02.webp"],
  "carnation-fuchsia": ["carnation-fuchsia-01.webp", "carnation-fuchsia-02.webp"],
  "lisianthus-pink": ["lisianthus-pink-01.webp", "lisianthus-pink-02.webp"],
  eucalyptus: ["eucalyptus-01.webp"],
};

export const DEFAULT_BOUQUET_BUILDER_SETTINGS: BouquetBuilderSettings = {
  enabled: true,
  defaultMode: "pick",
  defaultSize: "medium",
  floristMixUnitPriceDzd: 450,
  floristMixStemIds: [
    "rose-red",
    "rose-white",
    "chrysanthemum-white",
    "lisianthus-pink",
    "rose-pale",
    "carnation-fuchsia",
    "eucalyptus",
  ],
  enabledStemIds: Object.keys(flowerPhotos),
  sizes: {
    small: { label: "صغير", min: 5, max: 9, wrappingFeeDzd: 500 },
    medium: { label: "متوسط", min: 7, max: 13, wrappingFeeDzd: 700 },
    large: { label: "كبير", min: 11, max: 21, wrappingFeeDzd: 1000 },
  },
  wrappingOptions: [
    { id: "black", label: "أسود", color: "#1d1a1b", imageUrl: `${wrappingImageBase}/wrapping/black`, isActive: true },
    { id: "white", label: "أبيض", color: "#fdfcfb", imageUrl: `${wrappingImageBase}/wrapping/white`, isActive: true },
    { id: "red", label: "أحمر", color: "#c8102e", imageUrl: `${wrappingImageBase}/wrapping/red`, isActive: true },
    { id: "pink", label: "وردي", color: "#f4a7c0", imageUrl: `${wrappingImageBase}/wrapping/pink`, isActive: true },
  ],
  flowerImages: Object.fromEntries(Object.entries(flowerPhotos).map(([id, files]) => [
    id,
    files.map((file) => `${flowerImageBase}/flowers/${file}`),
  ])),
  foliageImageUrl: "https://res.cloudinary.com/xwkdk7kd/image/upload/c_limit,w_220/f_webp/q_auto/foli-flora/bouquet-builder/foliage/sprig",
  copy: {
    title: "نسّق باقتك",
    wrappingHeading: "لون التغليف",
    sizeHeading: "الحجم",
    modeHeading: "الطريقة",
    stemsHeading: "السيقان",
    pickModeLabel: "أختار سيقاني",
    floristModeLabel: "تركيبة بائع الزهور",
    floristInstructions: "اختر عدد السيقان، وسينسّق بائع الزهور أجمل ما وصل اليوم.",
    suggestButton: "اقترح لي باقة",
    resetButton: "ابدأ من جديد",
    notesHeading: "كلمة لبائع الزهور",
    optionalLabel: "اختياري",
    notePlaceholder: "مناسبة، لون يجب تجنّبه…",
    deliveryHint: "استلام أو توصيل · الدفع عند التسليم أو عبر الإنترنت · تأكيد هاتفيًا.",
    flowersAllLabel: "الكل",
    rosesLabel: "ورد",
    carnationsLabel: "قرنفل",
    chrysanthemumsLabel: "أقحوان",
    otherFlowersLabel: "أخرى",
    hintAddMore: "اختر {count} سيقان إضافية على الأقل.",
    hintMaxReached: "وصلت إلى الحد الأقصى لهذا الحجم.",
    hintReady: "باقتك جاهزة، ويمكنك إضافة المزيد.",
    checkoutButton: "إتمام الطلب",
    checkoutTitle: "إتمام الطلب",
    namePlaceholder: "الاسم",
    phonePlaceholder: "رقم الهاتف",
    pickupLabel: "استلام من المحل",
    deliveryLabel: "توصيل",
    addressPlaceholder: "عنوان التوصيل",
    dateLabel: "تاريخ الاستلام",
    sendOrderLabel: "إرسال الطلب",
    backLabel: "رجوع",
    invalidFormMessage: "أكمل الاسم والهاتف والعنوان للتوصيل.",
    submittingMessage: "جارٍ تسجيل الطلب…",
    orderSuccessMessage: "تم إرسال طلبك للمشغل، رقم الطلب {orderNumber}.",
    unavailableMessage: "بعض السيقان المطلوبة غير متوفرة الآن. عدّل الباقة وحاول مجددًا.",
    genericErrorMessage: "تعذر تسجيل الطلب. تحقق من الاتصال وحاول مجددًا.",
  },
};

export function normalizeBouquetBuilderSettings(
  value: Partial<BouquetBuilderSettings> | null | undefined,
): BouquetBuilderSettings {
  const source = value ?? {};
  const base = DEFAULT_BOUQUET_BUILDER_SETTINGS;
  return {
    ...base,
    ...source,
    sizes: { ...base.sizes, ...source.sizes },
    wrappingOptions: source.wrappingOptions ?? base.wrappingOptions,
    floristMixStemIds: source.floristMixStemIds ?? base.floristMixStemIds,
    enabledStemIds: source.enabledStemIds ?? base.enabledStemIds,
    flowerImages: { ...base.flowerImages, ...source.flowerImages },
    foliageImageUrl: source.foliageImageUrl ?? base.foliageImageUrl,
    copy: { ...base.copy, ...source.copy },
  };
}
