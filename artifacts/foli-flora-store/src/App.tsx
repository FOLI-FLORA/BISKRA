import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Flower2, LoaderCircle, MapPin, Menu, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { FaFacebookF, FaInstagram, FaTiktok } from 'react-icons/fa6';
import { Route, Switch, Router as WouterRouter, Redirect, useLocation, useParams } from 'wouter';
import {
  getGetStoreSettingsQueryKey, getListCustomBouquetStemsQueryKey, getListStoreProductsQueryKey, useGetStoreProduct,
  useGetStoreSettings, useListCustomBouquetStems, useListStoreCategories, useListStoreProducts, usePlaceOrder,
} from '@workspace/api-client-react';
import type { CustomBouquetStem, OrderInput, StoreProduct, StoreSettings } from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { ImageLightbox } from '@/components/image-lightbox';
import { CustomBouquetBuilderFrame } from '@/components/custom-bouquet-builder-frame';
import { ProductColorBadge, ProductColorPicker } from '@/components/product-color-picker';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LanguageSwitcher, LocaleProvider, useLocale } from '@/lib/locale';
import type { Locale } from '@/lib/locale';
import { apiCredentials, apiUrl } from '@/lib/api-url';
import { storefrontImageUrl } from '@/lib/storefront-asset';
import type { ProductColorId } from '@/lib/product-colors';
import NotFound from '@/pages/not-found';
import { AdminApp } from '@/pages/admin';

type CartLine = { kind: 'product'; product: StoreProduct; quantity: number; selectedColor?: ProductColorId } | { kind: 'flower'; stem: CustomBouquetStem; quantity: number };
let hasShownStoreSplash = false;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const money = (amount: number, locale: Locale) => `${Math.round(amount).toLocaleString(`${locale}-DZ`)} ${locale === 'ar' ? 'دج' : 'DA'}`;
const cartLineKey = (line: CartLine) => line.kind === 'product' ? `product-${line.product.id}-${line.selectedColor ?? 'none'}` : `flower-${line.stem.id}`;
const cartLineName = (line: CartLine) => line.kind === 'product' ? line.product.name : `${line.stem.name} · ${line.stem.variety}`;
const cartLinePrice = (line: CartLine) => line.kind === 'product' ? line.product.priceDzd : line.stem.unitPriceDzd;
const flowersCategory = 'Flowers';
const imageUrl = (url?: string) => {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${(import.meta.env.BASE_URL || '/').replace(/\/$/, '')}/${url.replace(/^\/+/, '')}`;
};
const productImage = (product: StoreProduct) => imageUrl(product.images?.[0]);
function stripBase(path: string): string {
  return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path;
}

function Header({ cartCount, onCart, overHero = false }: { cartCount?: number; onCart?: () => void; overHero?: boolean }) {
  const [, navigate] = useLocation();
  const { t } = useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 24);
  useEffect(() => {
    if (!overHero) {
      setIsScrolled(true);
      return;
    }
    const updateScrollState = () => setIsScrolled(window.scrollY > 24);
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    return () => window.removeEventListener('scroll', updateScrollState);
  }, [overHero]);
  const goTo = (target: string) => {
    setMenuOpen(false);
    if (target === 'sign-in') navigate('/sign-in');
    else if (target === 'collections') navigate('/PRODUCTS');
    else if (window.location.pathname === '/' || window.location.pathname === basePath || window.location.pathname === `${basePath}/`) {
      document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' });
    } else navigate(`${basePath || ''}/#${target}`);
  };
  return <header className={`store-header sticky top-0 z-30 ${overHero ? `store-header--hero${isScrolled ? ' is-scrolled' : ''}` : ''}`}>
    <div className="header-inner mx-auto grid h-[74px] max-w-[1440px] grid-cols-3 items-center px-4 sm:px-8 lg:px-12">
      <div className="flex items-center">
        <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-controls="store-navigation" aria-label={t(menuOpen ? 'Close navigation menu' : 'Open navigation menu')} className="header-icon flex h-11 w-11 items-center justify-center transition-colors hover:text-[#a94e36]">
          {menuOpen ? <X size={19} strokeWidth={1.5} /> : <Menu size={20} strokeWidth={1.45} />}
        </button>
      </div>
      <a
        href={`${basePath || ''}/`}
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          setMenuOpen(false);
          navigate('/');
          window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        }}
        className="wordmark-link mx-auto block"
        aria-label={t('Foli FLORA home')}
      >
      <img src={storefrontImageUrl(overHero && !isScrolled ? 'foli-flora-wordmark-white.png' : 'foli-flora-wordmark-atelier.png')} alt="Foli FLORA" className="header-wordmark" />
      </a>
      <div className="flex items-center justify-end gap-2">
        <LanguageSwitcher compact={Boolean(onCart)} />
        {onCart && <button type="button" onClick={onCart} className="header-bag relative flex items-center gap-2 px-2 py-2 transition-colors hover:text-[#a94e36]" aria-label={`${t('Open order bag')}${cartCount ? `, ${cartCount} ${t('items')}` : ''}`}>
          <ShoppingBag size={18} strokeWidth={1.45} /><span className="mono text-[9px] uppercase tracking-[.18em]">{t('Bag')}</span>
          {cartCount ? <span className="absolute -right-1 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#a94e36] px-1 text-[9px] text-white">{cartCount}</span> : null}
        </button>}
      </div>
    </div>
    <nav id="store-navigation" aria-label={t('Main navigation')} hidden={!menuOpen} className="store-menu absolute left-0 right-0 top-full z-40 border-t border-[#cdbda8] px-6 py-7 shadow-lg sm:px-10">
      <div className="mx-auto flex max-w-[1320px] flex-col gap-5 sm:flex-row sm:items-center sm:justify-center sm:gap-12">
        <button type="button" onClick={() => goTo('collections')} className="menu-link text-left">{t('The collection')} <ArrowRight size={14} /></button>
        <button type="button" onClick={() => goTo('atelier')} className="menu-link text-left">{t('Our atelier')} <ArrowRight size={14} /></button>
        <button type="button" onClick={() => goTo('sign-in')} className="menu-link text-left">{t('Owner sign in')} <ArrowRight size={14} /></button>
      </div>
    </nav>
  </header>;
}

function StoreFooter({ className = '' }: { className?: string }) {
  const { t } = useLocale();
  const homeHref = `${basePath || ''}/`;
  const collectionHref = `${basePath || ''}/PRODUCTS`;
  const atelierHref = `${homeHref}#atelier`;

  return <footer id="site-footer" className={`flora-footer ${className}`}>
    <section className="footer-note relative isolate overflow-hidden border-b border-[#c79b58]/35">
      <img src={storefrontImageUrl('atelier-vase.jpg')} alt="" aria-hidden="true" className="footer-note-image pointer-events-none absolute right-0 top-0 h-full object-cover" />
      <div className="footer-note-shade pointer-events-none absolute inset-0" />
      <div className="footer-note-inner relative mx-auto flex max-w-[1440px] items-center px-6 py-12 sm:px-10 sm:py-14 lg:px-20">
        <div className="max-w-xl">
          <p className="mono text-[9px] uppercase tracking-[.24em] text-[#d5b478]">{t('A little note from the atelier')}</p>
          <h2 className="serif mt-3 text-4xl leading-none sm:text-5xl">{t('Stay in the loop')}</h2>
          <p className="mt-3 max-w-md text-[11px] leading-6 text-[#d4c5b3]">{t('Discover seasonal arrangements, new collections, and thoughtful details from Foli FLORA.')}</p>
          <div aria-hidden="true" className="footer-signup-form mt-5 flex max-w-[470px] items-stretch gap-2">
            <span className="footer-signup-placeholder min-w-0 flex-1 px-4 py-3 text-[10px]">{t('Your email address')}</span>
            <span className="footer-signup-button inline-flex items-center justify-center gap-2 px-5 py-3 text-[9px] uppercase tracking-[.15em]">
              {t('Subscribe')} <ArrowRight size={13} />
            </span>
          </div>
        </div>
      </div>
    </section>
    <div className="footer-main mx-auto grid max-w-[1440px] grid-cols-2 gap-8 px-6 py-10 text-center md:grid-cols-[1.2fr_.8fr_.8fr_1fr] md:gap-10 sm:px-10 sm:py-12 lg:px-20">
      <div className="col-span-2 flex flex-col items-center md:col-span-1">
        <a href={homeHref} aria-label={t('Foli FLORA home')} className="inline-flex justify-center">
          <img src={storefrontImageUrl('foli-flora-wordmark-white.png')} alt="Foli FLORA" className="footer-wordmark" />
        </a>
        <p className="mono mt-2 text-[8px] font-semibold uppercase tracking-[.2em] text-[#b9a58e]">{t('Flowers, thoughtfully arranged')}</p>
        <p className="mt-4 max-w-xs text-[10px] font-semibold leading-5 text-[#d4c5b3]">{t('Composed by hand in Algeria. Made slowly, and given generously.')}</p>
        <p className="mt-4 text-[11px] font-semibold leading-5 text-[#e0d3c3]">Fleurs naturelles<br />Préparation des espaces verts</p>
      </div>
      <nav aria-label={t('Quick links')}>
        <h3 className="mono mb-4 text-[9px] font-bold uppercase tracking-[.18em] text-[#d5b478]">{t('Quick links')}</h3>
        <ul className="space-y-3">
          <li><a className="footer-link" href={homeHref}>{t('Home')}</a></li>
          <li><a className="footer-link" href={collectionHref}>{t('The collection')}</a></li>
          <li><a className="footer-link" href={atelierHref}>{t('Our atelier')}</a></li>
        </ul>
      </nav>
      <nav aria-label={t('Support')}>
        <h3 className="mono mb-4 text-[9px] font-bold uppercase tracking-[.18em] text-[#d5b478]">{t('Support')}</h3>
        <ul className="space-y-3">
          <li><a className="footer-link" href={atelierHref}>{t('Delivery information')}</a></li>
          <li><a className="footer-link" href={atelierHref}>{t('Contact the atelier')}</a></li>
          <li><a className="footer-link" href={collectionHref}>{t('Ordering details')}</a></li>
        </ul>
      </nav>
      <div className="col-span-2 flex flex-col items-center md:col-span-1">
        <h3 className="mono mb-4 text-[9px] font-bold uppercase tracking-[.18em] text-[#d5b478]">{t('Contact')}</h3>
        <ul className="space-y-3">
          <li><a className="footer-link" href="tel:+213550208263">0550 20 82 63</a></li>
          <li><a className="footer-link" href="tel:+21333101363">033 101 363</a></li>
        </ul>
        <p className="mono mb-3 mt-6 text-[8px] font-semibold uppercase tracking-[.16em] text-[#b9a58e]">{t('Follow us')}</p>
        <ul className="flex items-center justify-center gap-3">
          <li><a className="footer-social-icon" href="https://www.instagram.com/foli_flora_biskra/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" title="Instagram"><FaInstagram size={15} aria-hidden="true" /></a></li>
          <li><a className="footer-social-icon" href="https://www.facebook.com/p/Foli-Flora-100063689257926/" target="_blank" rel="noopener noreferrer" aria-label="Facebook" title="Facebook"><FaFacebookF size={15} aria-hidden="true" /></a></li>
          <li><a className="footer-social-icon" href="https://www.tiktok.com/@foli_flora_biskra" target="_blank" rel="noopener noreferrer" aria-label="TikTok" title="TikTok"><FaTiktok size={15} aria-hidden="true" /></a></li>
        </ul>
      </div>
    </div>
    <div className="footer-bottom relative overflow-hidden border-t border-[#c79b58]/25 px-6 py-5 sm:px-10 lg:px-20">
      <svg aria-hidden="true" viewBox="0 0 1440 48" preserveAspectRatio="none" className="footer-wave pointer-events-none absolute inset-x-0 top-0 h-12 w-full">
        <path d="M0 26 C170 3 245 45 420 23 S690 5 860 27 S1120 42 1440 13" fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth="1" />
        <path d="M0 36 C200 17 310 50 500 31 S800 14 980 35 S1240 45 1440 25" fill="none" stroke="currentColor" strokeOpacity=".22" strokeWidth="1" />
      </svg>
      <p className="relative mono text-center text-[8px] font-semibold uppercase tracking-[.14em] text-[#b9a58e]">© {new Date().getFullYear()} Foli FLORA · {t('Composed by hand, in Algeria')}</p>
    </div>
  </footer>;
}

function StoreError({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useLocale();
  return <div className="border border-dashed border-[#c9b99e] bg-[#f6efe4] px-6 py-12 text-center"><p className="serif text-3xl">{t('We’ll be right back.')}</p><p className="mx-auto mt-3 max-w-md text-xs leading-5 text-[#806955]">{error instanceof Error ? error.message : t('The collection could not be loaded right now.')}</p><button type="button" onClick={retry} className="mt-6 border-b border-[#a94e36] pb-1 text-[10px] uppercase tracking-[.15em] text-[#a94e36]">{t('Try again')}</button></div>;
}
function ProductSkeletons() {
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }, (_, index) => <div className="animate-pulse" key={index}><div className="aspect-[.88] bg-[#e1d2bd]" /><div className="mt-4 h-5 w-1/2 bg-[#e1d2bd]" /><div className="mt-2 h-3 w-2/3 bg-[#e1d2bd]" /></div>)}</div>;
}
function ProductColorDialog({
  product,
  onClose,
  onAdd,
}: {
  product: StoreProduct;
  onClose: () => void;
  onAdd: (color: ProductColorId) => void;
}) {
  const { t } = useLocale();
  const [selectedColor, setSelectedColor] = useState<ProductColorId | null>(null);
  return createPortal(<div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
    <button type="button" className="absolute inset-0 bg-[#241811]/55" onClick={onClose} aria-label={t('Cancel')} />
    <section role="dialog" aria-modal="true" aria-label={`${t('Color')} ${product.name}`} className="relative z-10 w-full max-w-md border border-[#d8c9b5] bg-[#f5ecde] p-5 shadow-2xl sm:p-7">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="serif text-2xl">{product.name}</h2>
        <button type="button" onClick={onClose} className="border-b border-[#a94e36] pb-1 text-[10px] uppercase tracking-[.12em] text-[#a94e36]">{t('Cancel')}</button>
      </div>
      <ProductColorPicker options={product.availableColors} value={selectedColor} onChange={setSelectedColor} />
      <button type="button" disabled={!selectedColor} onClick={() => selectedColor && onAdd(selectedColor)} className="mt-5 w-full bg-[#a94e36] px-4 py-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45">
        {t('Add {name} to bag').replace('{name}', product.name)}
      </button>
    </section>
  </div>, document.body);
}

function ProductCard({ product, onAdd }: { product: StoreProduct; onAdd: (product: StoreProduct, color?: ProductColorId) => void }) {
  const [, navigate] = useLocation();
  const { t, locale } = useLocale();
  const [colorDialogOpen, setColorDialogOpen] = useState(false);
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const isPendingConfirmation = product.hasPendingReservation && product.availableStock <= 0;
  const addProduct = () => {
    if (product.colorSelectionEnabled) setColorDialogOpen(true);
    else onAdd(product);
  };
  return <article className="product-card group">
    <div className="store-image relative aspect-[.88] overflow-hidden">
      <button type="button" onClick={() => product.images?.length ? setZoomIndex(0) : navigate(`/product/${encodeURIComponent(product.slug)}`)} className={`absolute inset-0 w-full text-left ${product.images?.length ? 'cursor-zoom-in' : 'cursor-pointer'}`} aria-label={t(product.images?.length ? 'Enlarge image of {name}' : 'View {name}').replace('{name}', product.name)}>
        {product.images?.[0] ? <img src={productImage(product)} alt={product.name} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[#aa9278]"><Flower2 size={40} strokeWidth={1} /></div>}
      </button>
      <span className="mono absolute left-3 top-3 bg-[#f5ecde]/90 px-2 py-1 text-[8px] uppercase tracking-[.13em] text-[#594738]">{product.categoryName === 'Bouquet du jour' ? t('Bouquet du jour') : product.categoryName}</span>
      <button type="button" onClick={addProduct} disabled={product.availableStock <= 0} className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center bg-[#a94e36] text-[#fff7ed] transition-colors hover:bg-[#843b2a] disabled:cursor-not-allowed disabled:bg-[#9b8b79]" aria-label={t('Add {name} to bag').replace('{name}', product.name)}><Plus size={18} /></button>
    </div>
    <button type="button" onClick={() => navigate(`/product/${encodeURIComponent(product.slug)}`)} className="mt-4 flex w-full items-start justify-between gap-4 text-left">
      <span><span className="serif block text-2xl leading-none">{product.name}</span><span className="mt-2 block line-clamp-2 text-[11px] leading-5 text-[#806955]">{product.description}</span></span><span className="mono whitespace-nowrap pt-1 text-[10px]">{money(product.priceDzd, locale)}</span>
    </button>
    <div className="mt-3 flex justify-between text-[9px] uppercase tracking-[.12em]"><span className="text-[#a94e36]">{t(isPendingConfirmation ? 'Awaiting atelier confirmation' : product.availableStock > 0 ? 'Composed to order' : 'Temporarily unavailable')}</span><span className="text-[#887767]">{product.availableStock > 0 ? `${product.availableStock} ${t('available')}` : t(isPendingConfirmation ? 'Reserved until order review' : 'Restocking soon')}</span></div>
    <ImageLightbox images={(product.images ?? []).map(imageUrl)} title={product.name} index={zoomIndex} onIndexChange={setZoomIndex} />
    {colorDialogOpen && <ProductColorDialog product={product} onClose={() => setColorDialogOpen(false)} onAdd={(color) => { onAdd(product, color); setColorDialogOpen(false); }} />}
  </article>;
}

function FlowerCard({ stem, onAdd }: { stem: CustomBouquetStem; onAdd: (stem: CustomBouquetStem) => void }) {
  const { t, locale } = useLocale();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const iconColor = ['#f4f1ea', '#fbf8f3', '#f3f1e0', '#ffffff'].includes(stem.color.toLowerCase()) ? '#8e5a42' : stem.color;
  const images = stem.imageUrls?.length ? stem.imageUrls : stem.imageUrl ? [stem.imageUrl] : [];
  const visibleImageIndex = images.length ? activeImageIndex % images.length : 0;
  const activeImage = images[visibleImageIndex];
  return <article className="product-card group" data-testid={`card-flower-${stem.id}`}>
    <div className="store-image relative flex aspect-[.88] items-center justify-center overflow-hidden bg-[#e1d2bd]">
      {activeImage
        ? <button type="button" onClick={() => setZoomIndex(visibleImageIndex)} className="absolute inset-0 cursor-zoom-in" aria-label={t('Enlarge image of {name}').replace('{name}', `${stem.name} ${stem.variety}`)}><img src={activeImage} alt={`${stem.name} · ${stem.variety}`} className="h-full w-full object-cover" /></button>
        : <><div className="absolute inset-0 opacity-50" style={{ background: `radial-gradient(circle at 50% 45%, ${stem.color} 0%, transparent 48%)` }} />
          <span className="relative flex h-40 w-40 items-center justify-center rounded-full border border-[#f5ecde]/70 bg-[#f5ecde]/65" style={{ color: iconColor }}>
            <Flower2 size={78} strokeWidth={1.1} aria-hidden="true" />
          </span></>}
      {images.length > 1 && <>
        <button type="button" onClick={() => setActiveImageIndex((index) => (index - 1 + images.length) % images.length)} className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-[#f5ecde]/90 text-[#493224] shadow-sm" aria-label={t('Previous flower photo')}><ArrowLeft size={15} /></button>
        <button type="button" onClick={() => setActiveImageIndex((index) => (index + 1) % images.length)} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-[#f5ecde]/90 text-[#493224] shadow-sm" aria-label={t('Next flower photo')}><ArrowRight size={15} /></button>
        <span className="absolute bottom-3 left-3 bg-[#f5ecde]/90 px-2 py-1 text-[9px] text-[#594738]" aria-live="polite">{visibleImageIndex + 1} / {images.length}</span>
      </>}
      <span className="mono absolute left-3 top-3 bg-[#f5ecde]/90 px-2 py-1 text-[8px] uppercase tracking-[.13em] text-[#594738]">{t('Flowers')}</span>
      <button type="button" onClick={() => onAdd(stem)} disabled={stem.availableStock <= 0} data-testid={`button-add-flower-${stem.id}`} className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center bg-[#a94e36] text-[#fff7ed] transition-colors hover:bg-[#843b2a] disabled:cursor-not-allowed disabled:bg-[#9b8b79]" aria-label={t('Add {name} to bag').replace('{name}', `${stem.name} ${stem.variety}`)}><Plus size={18} /></button>
    </div>
    <div className="mt-4 flex items-start justify-between gap-4">
      <div><h2 className="serif text-2xl leading-none">{stem.name}</h2><p className="mt-2 text-[11px] leading-5 text-[#806955]">{stem.variety}</p></div>
      <span className="mono whitespace-nowrap pt-1 text-[10px]">{money(stem.unitPriceDzd, locale)} / {t('stem')}</span>
    </div>
    <div className="mt-3 flex items-center justify-between border-t border-[#c9b99e]/60 pt-3 text-[9px] uppercase tracking-[.12em]">
      <span className="flex items-center gap-2 text-[#806955]"><span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: stem.color }} />{t('Color')}</span>
      <span className={stem.availableStock > 0 ? 'text-[#a94e36]' : 'text-[#887767]'}>{stem.availableStock} {t('available')}</span>
    </div>
    <ImageLightbox images={images} title={`${stem.name} · ${stem.variety}`} index={zoomIndex} onIndexChange={(index) => { setZoomIndex(index); if (index !== null) setActiveImageIndex(index); }} />
  </article>;
}

function FeaturedProducts({ products, onAdd }: { products: StoreProduct[]; onAdd: (product: StoreProduct) => void }) {
  const [, navigate] = useLocation();
  const { t } = useLocale();
  const sectionRef = useRef<HTMLElement | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const slidesRef = useRef<Array<HTMLDivElement | null>>([]);
  const scrollSyncFrame = useRef<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isInView, setIsInView] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const carousel = carouselRef.current;
    const observerTarget = carousel ?? sectionRef.current;
    if (!observerTarget) return;
    if (!('IntersectionObserver' in window)) {
      setRevealed(true);
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        setIsInView(entry.isIntersecting);
        if (!entry.isIntersecting) continue;
        setRevealed(true);
      }
    }, { threshold: 0.2 });
    observer.observe(observerTarget);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotionPreference = () => setPrefersReducedMotion(motionPreference.matches);
    updateMotionPreference();
    motionPreference.addEventListener('change', updateMotionPreference);
    return () => motionPreference.removeEventListener('change', updateMotionPreference);
  }, []);

  useEffect(() => {
    if (products.length < 2 || !isInView || isHovered || isFocused || prefersReducedMotion) return;
    const timeout = window.setTimeout(() => {
      const nextIndex = (activeIndex + 1) % products.length;
      slidesRef.current[nextIndex]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
      setActiveIndex(nextIndex);
    }, 3000);
    return () => window.clearTimeout(timeout);
  }, [activeIndex, isFocused, isHovered, isInView, prefersReducedMotion, products.length]);

  useEffect(() => () => {
    if (scrollSyncFrame.current !== null) cancelAnimationFrame(scrollSyncFrame.current);
  }, []);

  function moveFeaturedProduct(direction: -1 | 1) {
    const nextIndex = Math.max(0, Math.min(products.length - 1, activeIndex + direction));
    slidesRef.current[nextIndex]?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'nearest', inline: 'start' });
    setActiveIndex(nextIndex);
  }

  function syncActiveProduct() {
    if (scrollSyncFrame.current !== null) return;
    scrollSyncFrame.current = requestAnimationFrame(() => {
      scrollSyncFrame.current = null;
      const carousel = carouselRef.current;
      if (!carousel) return;
      const rightEdge = carousel.getBoundingClientRect().right;
      let nearestIndex = 0;
      let nearestDistance = Number.POSITIVE_INFINITY;
      slidesRef.current.forEach((slide, index) => {
        if (!slide) return;
        const distance = Math.abs(slide.getBoundingClientRect().right - rightEdge);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      });
      setActiveIndex(nearestIndex);
    });
  }

  return <section
    ref={sectionRef}
    onPointerEnter={(event) => { if (event.pointerType === 'mouse') setIsHovered(true); }}
    onPointerLeave={(event) => { if (event.pointerType === 'mouse') setIsHovered(false); }}
    onFocusCapture={(event) => {
      if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) setIsFocused(true);
    }}
    onBlurCapture={(event) => {
      const nextTarget = event.relatedTarget;
      if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) setIsFocused(false);
    }}
    className="border-t border-[#c9b99e] bg-[#f0e8d9]"
  >
    <div className="mx-auto max-w-[1440px] px-6 py-16 sm:px-10 lg:px-20 lg:py-20">
      <div className="mb-9 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div><p className="mono mb-3 text-[9px] uppercase tracking-[.24em] text-[#a94e36]">{t('Ready bouquets')}</p><h2 className="serif text-4xl leading-none sm:text-5xl">{t('Bouquet du jour')}</h2><p className="mt-3 max-w-md text-[12px] leading-6 text-[#806955]">{t('Ready bouquets from the atelier’s daily selection.')}</p></div>
        <button type="button" onClick={() => navigate('/PRODUCTS')} className="flex w-fit items-center gap-2 border-b border-[#a94e36] pb-1 text-[9px] uppercase tracking-[.15em] text-[#a94e36] hover:text-[#843b2a]">{t('View the collection')} <ArrowRight size={13} /></button>
      </div>
      {products.length > 0 ? <div ref={carouselRef} id="featured-products-carousel" dir="rtl" onScroll={syncActiveProduct} className="featured-products-track" role="region" aria-label={t('Featured products')} tabIndex={0}>
        {products.map((product, index) => <div key={product.id} dir="ltr" ref={(element) => { slidesRef.current[index] = element; }} className={`featured-product-slide featured-product-reveal ${revealed ? 'is-visible' : ''}`} style={{ transitionDelay: `${index * 140}ms` }} role="group" aria-roledescription="slide" aria-label={t('{current} of {total}').replace('{current}', String(index + 1)).replace('{total}', String(products.length))}><ProductCard product={product} onAdd={onAdd} /></div>)}
      </div> : <div className="border border-dashed border-[#c9b99e] py-10 text-center">
        <p className="serif text-3xl italic">{t('No ready bouquets yet.')}</p>
        <p className="mt-3 text-xs text-[#806955]">{t('Add ready bouquets in admin under Bouquet du jour.')}</p>
      </div>}
      {products.length > 0 && <div className="mt-5 flex items-center justify-between gap-4">
        <p className="mono text-[8px] uppercase tracking-[.15em] text-[#806d5b]">
          {t(prefersReducedMotion ? 'Autoplay off · reduced motion' : isHovered || isFocused ? 'Autoplay paused' : 'Autoplay · every 3 seconds')}
          {products.length > 1 && <span className="ml-3">{String(activeIndex + 1).padStart(2, '0')} / {String(products.length).padStart(2, '0')}</span>}
        </p>
        {products.length > 1 && <div dir="rtl" role="group" className="flex items-center gap-2" aria-label={t('Featured product navigation')}>
          <button type="button" onClick={() => moveFeaturedProduct(1)} disabled={activeIndex >= products.length - 1} aria-label={t('Next featured product')} aria-controls="featured-products-carousel" className="flex h-10 w-10 items-center justify-center border border-[#c9b99e] text-[#3a271b] transition-colors hover:border-[#a94e36] hover:bg-[#e8dac5] disabled:cursor-not-allowed disabled:opacity-40"><ArrowLeft size={15} /></button>
          <button type="button" onClick={() => moveFeaturedProduct(-1)} disabled={activeIndex <= 0} aria-label={t('Previous featured product')} aria-controls="featured-products-carousel" className="flex h-10 w-10 items-center justify-center border border-[#c9b99e] text-[#3a271b] transition-colors hover:border-[#a94e36] hover:bg-[#e8dac5] disabled:cursor-not-allowed disabled:opacity-40"><ArrowRight size={15} /></button>
        </div>}
      </div>}
    </div>
  </section>;
}

function prepareBouquetMotion(source: string) {
  const assetBase = `${import.meta.env.BASE_URL}assets/hero-motion/`;
  let html = source.replace('<head>', `<head><base href="${assetBase}">`);
  html = html.replace('</head>', '<style>html,body,svg{background:#f0e8d9!important}</style></head>');
  html = html
    .replaceAll('images/left-bouquet.png', 'images/left-bouquet.webp')
    .replaceAll('images/right-bouquet.png', 'images/right-bouquet.webp')
    .replaceAll('images/arm-extension.png', 'images/arm-extension.webp')
    .replaceAll('images/right-arm-extension.png', 'images/right-arm-extension.webp')
    .replace(
      /html\{height:auto;min-height:100%\}\s*body\{display:block;height:500vh;min-height:500vh;overflow-y:visible\}/,
      'html{height:100%;min-height:100%;overflow:hidden}body{display:block;height:100dvh;min-height:100dvh;overflow:hidden}',
    )
    .replace('function syncScrollScene(){', 'let externalProgress=0;\n  function syncScrollScene(){')
    .replace(
      /const maxScroll=Math\.max\(1,document\.documentElement\.scrollHeight-innerHeight\);\s*const progress=clamp01\(scrollY\/maxScroll\);/,
      'const progress=externalProgress;',
    )
    .replace(
      "addEventListener('scroll',syncScrollScene,{passive:true});",
      "addEventListener('scroll',syncScrollScene,{passive:true});\n  addEventListener('message',event=>{if(event.source!==parent||event.data?.type!=='foli-flora-motion-progress')return;externalProgress=clamp01(Number(event.data.progress)||0);syncScrollScene()});",
    );

  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim();
  if (cloudName) {
    const motionImageBase = `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/foli-flora/storefront/hero-motion/images/`;
    for (const filename of ['left-bouquet.webp', 'right-bouquet.webp', 'arm-extension.webp', 'right-arm-extension.webp']) {
      html = html.replaceAll(`images/${filename}`, `${motionImageBase}${filename.replace(/\.webp$/, '')}`);
    }
  }

  if (!html.includes('#f0e8d9') || !html.includes('let externalProgress=0;') || !html.includes('const progress=externalProgress;') || html.includes('images/left-bouquet.png')) {
    throw new Error('The bouquet motion file could not be adapted for the storefront scroll section.');
  }
  return html;
}

function HeroMotionSequence() {
  const [, navigate] = useLocation();
  const { t } = useLocale();
  const sectionRef = useRef<HTMLElement | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [motionHtml, setMotionHtml] = useState('');
  const [loadError, setLoadError] = useState('');
  const [activeBouquet, setActiveBouquet] = useState<'noire' | 'rose' | 'blanc' | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}assets/hero-motion/index.html`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Motion file request failed (${response.status}).`);
        return response.text();
      })
      .then((source) => setMotionHtml(prepareBouquetMotion(source)))
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') return;
        setLoadError(error instanceof Error ? error.message : 'The bouquet motion could not be loaded.');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!motionHtml) return;
    let frameRequest = 0;
    const sendProgress = () => {
      frameRequest = 0;
      const section = sectionRef.current;
      const frame = frameRef.current;
      if (!section || !frame?.contentWindow) return;
      const scrollDistance = Math.max(1, section.offsetHeight - window.innerHeight);
      const sectionTop = section.getBoundingClientRect().top + window.scrollY;
      const progress = Math.max(0, Math.min(1, (window.scrollY - sectionTop) / scrollDistance));
      frame.contentWindow.postMessage({ type: 'foli-flora-motion-progress', progress }, '*');
      const scene = progress < 0.16 ? 'noire' : progress >= 0.38 && progress < 0.53 ? 'rose' : progress >= 0.89 ? 'blanc' : null;
      setActiveBouquet((current) => current === scene ? current : scene);
    };
    const scheduleProgress = () => {
      if (!frameRequest) frameRequest = window.requestAnimationFrame(sendProgress);
    };
    const frame = frameRef.current;
    window.addEventListener('scroll', scheduleProgress, { passive: true });
    window.addEventListener('resize', scheduleProgress);
    frame?.addEventListener('load', scheduleProgress);
    scheduleProgress();
    return () => {
      window.removeEventListener('scroll', scheduleProgress);
      window.removeEventListener('resize', scheduleProgress);
      frame?.removeEventListener('load', scheduleProgress);
      if (frameRequest) window.cancelAnimationFrame(frameRequest);
    };
  }, [motionHtml]);

  return <section id="floral-motion" ref={sectionRef} aria-label={t('Foli FLORA bouquet motion')} className="relative bg-[#f0e8d9]" style={{ height: '500vh' }}>
    <div className="sticky top-0 h-[100dvh] overflow-hidden bg-[#f0e8d9]">
        {motionHtml && !loadError ? <iframe ref={frameRef} title={t('Animated floral handoff')} srcDoc={motionHtml} sandbox="allow-scripts" tabIndex={-1} className="h-full w-full border-0" /> : loadError ? <p role="alert" className="flex h-full items-center justify-center px-6 text-center text-sm text-[#806955]">{t('The bouquet motion could not be loaded.')}</p> : <p role="status" className="flex h-full items-center justify-center text-xs uppercase tracking-[.18em] text-[#806955]">{t('Preparing the floral motion')}</p>}
      {motionHtml && !loadError && <div className="pointer-events-none absolute inset-0 z-10" aria-live="off">
        {([
          ['noire', t('BOUQUET NOIRE')],
          ['rose', t('BOUQUET ROSE')],
          ['blanc', t('BOUQUET BLANC')],
        ] as const).map(([bouquet, title]) => <div key={bouquet} className={`motion-bouquet-info ${activeBouquet === bouquet ? 'is-active' : ''}`} aria-hidden={activeBouquet !== bouquet}>
          <h2 className="motion-bouquet-title mono">{title}</h2>
          <button type="button" onClick={() => navigate('/PRODUCTS')} className="motion-bouquet-explore">{t('EXPLORE')} <ArrowRight size={14} /></button>
        </div>)}
      </div>}
    </div>
  </section>;
}

function Checkout({ lines, onClose, onSuccess }: { lines: CartLine[]; onClose: () => void; onSuccess: () => void }) {
  const client = useQueryClient();
  const { t, locale } = useLocale();
  const placeOrder = usePlaceOrder();
  const [completeOrder, setCompleteOrder] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({ customerName: '', customerEmail: '', customerPhone: '', deliveryAddress: '', customerMessage: '' });
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const order: OrderInput = {
      customerName: form.customerName,
      ...(form.customerEmail.trim() ? { customerEmail: form.customerEmail.trim() } : {}),
      customerPhone: form.customerPhone,
      deliveryAddress: form.deliveryAddress,
      customerMessage: form.customerMessage,
       items: lines.flatMap((line) => line.kind === 'product' ? [{
         productId: line.product.id,
         quantity: line.quantity,
         ...(line.selectedColor ? { selectedColor: line.selectedColor } : {}),
       }] : []),
      flowerItems: lines.flatMap((line) => line.kind === 'flower' ? [{ stemId: line.stem.id, quantity: line.quantity }] : []),
    };
    placeOrder.mutate({ data: order }, {
      onSuccess: (result) => {
        setCompleteOrder(result.orderNumber);
        void Promise.all([
          client.invalidateQueries({ queryKey: getListStoreProductsQueryKey() }),
          client.invalidateQueries({ queryKey: getListCustomBouquetStemsQueryKey() }),
          client.invalidateQueries({ queryKey: getGetStoreSettingsQueryKey() }),
        ]);
        onSuccess();
      },
      onError: (requestError) => setError(requestError.message),
    });
  }
  return <div className="fixed inset-0 z-50 overflow-y-auto bg-[#241811]/65 p-3 sm:p-6">
    <section className="mx-auto my-4 max-w-4xl border border-[#d8c9b5] bg-[#f5ecde] shadow-2xl">
      <div className="flex items-center justify-between border-b border-[#d5c4ae] px-5 py-4 sm:px-8"><div><p className="mono text-[9px] uppercase tracking-[.19em] text-[#a94e36]">{t('A note for the atelier')}</p><h2 className="serif mt-1 text-3xl">{t(completeOrder ? 'Your order is with us.' : 'Delivery details')}</h2></div><button type="button" onClick={onClose} className="p-2" aria-label={t('Close order form')}><X size={19} /></button></div>
      {completeOrder ? <div className="px-6 py-14 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#98ae91] text-[#55765f]"><Check size={21} /></span><p className="mono mt-6 text-[9px] uppercase tracking-[.18em] text-[#55765f]">{t('Request received')}</p><p className="serif mt-2 text-4xl">{completeOrder}</p><p className="mx-auto mt-3 max-w-md text-xs leading-5 text-[#806955]">{t('Your flowers are reserved. The atelier will be in touch to confirm the details and delivery.')}</p><button className="mt-7 border-b border-[#a94e36] pb-1 text-[10px] uppercase tracking-[.16em] text-[#a94e36]" onClick={onClose} type="button">{t('Return to the collection')}</button></div> : <form onSubmit={submit} className="grid gap-8 px-5 py-6 sm:px-8 lg:grid-cols-[1fr_.8fr]">
        <div><p className="mono mb-5 text-[9px] uppercase tracking-[.18em]">{t('01 / Your details')}</p><div className="grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="mb-2 block text-[10px] text-[#685646]">{t('Name')}</span><input className="w-full border-b border-[#c9b99e] bg-transparent py-2 text-xs focus:border-[#a94e36] focus:outline-none" required minLength={2} maxLength={160} value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></label>
          <label><span className="mb-2 block text-[10px] text-[#685646]">{t('Email, if you use it')}</span><input className="w-full border-b border-[#c9b99e] bg-transparent py-2 text-xs focus:border-[#a94e36] focus:outline-none" type="email" maxLength={254} value={form.customerEmail} onChange={(e) => setForm({ ...form, customerEmail: e.target.value })} /></label>
          <label><span className="mb-2 block text-[10px] text-[#685646]">{t('Phone')}</span><input className="w-full border-b border-[#c9b99e] bg-transparent py-2 text-xs focus:border-[#a94e36] focus:outline-none" type="tel" required minLength={5} maxLength={40} value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} /></label>
          <label className="sm:col-span-2"><span className="mb-2 block text-[10px] text-[#685646]">{t('Delivery address')}</span><textarea className="w-full resize-y border-b border-[#c9b99e] bg-transparent py-2 text-xs focus:border-[#a94e36] focus:outline-none" required minLength={5} maxLength={1000} rows={3} value={form.deliveryAddress} onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })} /></label>
          <label className="sm:col-span-2"><span className="mb-2 block text-[10px] text-[#685646]">{t('A message for the card')} <span className="text-[#9a846e]">{t('(optional)')}</span></span><textarea className="w-full resize-y border-b border-[#c9b99e] bg-transparent py-2 text-xs focus:border-[#a94e36] focus:outline-none" maxLength={1000} rows={2} value={form.customerMessage} onChange={(e) => setForm({ ...form, customerMessage: e.target.value })} /></label>
        </div></div>
        <aside className="self-start bg-[#ece0ce] p-5">
          <p className="mono text-[9px] uppercase tracking-[.18em]">{t('02 / Your selection')}</p>
           <div className="mt-5 divide-y divide-[#d6c4ac]">{lines.map((line) => <div key={cartLineKey(line)} className="flex items-start justify-between gap-4 py-3"><span><span className="serif text-xl">{cartLineName(line)}</span>{line.kind === 'product' && line.selectedColor && <span className="mt-1 block text-[10px] text-[#806955]">{t('Color')}: <ProductColorBadge color={line.selectedColor} /></span>}<span className="mt-1 block text-[10px] text-[#806955]">{t('Quantity')} {line.quantity}</span></span><span className="mono pt-1 text-[10px]">{money(cartLinePrice(line), locale)} {t('each')}</span></div>)}</div>
          <p className="mt-4 text-[10px] leading-5 text-[#806955]">{t('The atelier will confirm availability and the complete total before fulfillment. No payment is taken online.')}</p>{error && <p className="mt-4 text-[10px] text-[#a94e36]" role="alert">{t(error)}</p>}<button type="submit" disabled={placeOrder.isPending} className="mt-5 flex w-full items-center justify-center gap-2 bg-[#a94e36] py-3.5 text-[10px] uppercase tracking-[.16em] text-[#fff7ed] transition-colors hover:bg-[#843b2a] disabled:opacity-60">{placeOrder.isPending ? <LoaderCircle size={15} className="animate-spin" /> : null}{t('Send order request')} <ArrowRight size={14} /></button>
        </aside>
      </form>}
    </section>
  </div>;
}

function PublicHome() {
  const [location, navigate] = useLocation();
  const { t, locale } = useLocale();
  const catalogOnly = stripBase(location).toUpperCase() === '/PRODUCTS';
  const productsQuery = useListStoreProducts();
  const stemsQuery = useListCustomBouquetStems();
  const categoriesQuery = useListStoreCategories();
  const settingsQuery = useGetStoreSettings();
  const [splashState, setSplashState] = useState<'visible' | 'hidden'>(() => catalogOnly || hasShownStoreSplash ? 'hidden' : 'visible');
  const [enterRequestedAt, setEnterRequestedAt] = useState<number | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [activeCategory, setActiveCategory] = useState('All pieces');
  const isLoading = productsQuery.isLoading || settingsQuery.isLoading;
  useEffect(() => {
    if (catalogOnly) window.scrollTo(0, 0);
  }, [catalogOnly]);
  useEffect(() => {
    if (splashState !== 'visible' || enterRequestedAt === null || isLoading) return;
    const enterAnimationDuration = 6500;
    const remainingDuration = Math.max(0, enterAnimationDuration - (Date.now() - enterRequestedAt));
    const timer = window.setTimeout(() => {
      hasShownStoreSplash = true;
      setSplashState('hidden');
    }, remainingDuration);
    return () => window.clearTimeout(timer);
  }, [enterRequestedAt, isLoading, splashState]);
  const products = productsQuery.data ?? [];
  const heroFlowerBagVideo = settingsQuery.data?.heroFlowerBagVideoUrl
    || `${import.meta.env.BASE_URL}assets/hero-flower-bag.mp4`;
  const heroFloralEditVideo = settingsQuery.data?.heroFloralEditVideoUrl
    || `${import.meta.env.BASE_URL}assets/hero-floral-edit.mp4`;
  const bouquetBuilderEnabled = settingsQuery.data?.bouquetBuilder.enabled !== false;
  const categories = useMemo(() => {
    const names = categoriesQuery.data
      ? [...categoriesQuery.data]
        .sort((a, b) => {
          const aPrimary = a.slug === 'bouquet-du-jour' || a.name === 'Bouquet du jour';
          const bPrimary = b.slug === 'bouquet-du-jour' || b.name === 'Bouquet du jour';
          return Number(bPrimary) - Number(aPrimary) || a.name.localeCompare(b.name);
        })
        .map((category) => category.name)
      : products.map((product) => product.categoryName);
    if (!names.includes(flowersCategory)) {
      const bouquetIndex = names.findIndex((name) => name === 'Bouquet du jour');
      names.splice(bouquetIndex < 0 ? 0 : bouquetIndex + 1, 0, flowersCategory);
    }
    return ['All pieces', ...new Set(names)];
  }, [categoriesQuery.data, products]);
  const visible = products.filter((product) => activeCategory === 'All pieces' || product.categoryName === activeCategory);
  const showFlowers = activeCategory === 'All pieces' || activeCategory === flowersCategory;
  const visibleStems = showFlowers ? stemsQuery.data ?? [] : [];
  const collectionLoading = productsQuery.isLoading || (showFlowers && stemsQuery.isLoading);
  const bouquetCategory = categoriesQuery.data?.find((category) => category.slug === 'bouquet-du-jour' || category.name === 'Bouquet du jour');
  const bouquetCategoryName = bouquetCategory?.name ?? 'Bouquet du jour';
  const bouquetProducts = products.filter((product) =>
    product.categoryName === bouquetCategoryName
    && !product.hasPendingReservation
    && product.availableStock > 0,
  );
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const add = (product: StoreProduct, color?: ProductColorId) => {
    if (product.availableStock < 1 || (product.colorSelectionEnabled && !color)) return;
    setCart((previous) => {
      const inCart = previous.reduce((sum, line) => sum + (line.kind === 'product' && line.product.id === product.id ? line.quantity : 0), 0);
      if (inCart >= product.availableStock) return previous;
      const selectedColor = product.colorSelectionEnabled ? color : undefined;
      const key = `product-${product.id}-${selectedColor ?? 'none'}`;
      const found = previous.find((line) => cartLineKey(line) === key);
      if (found?.kind === 'product') return previous.map((line) => cartLineKey(line) === key && line.kind === 'product' ? { ...line, quantity: line.quantity + 1 } : line);
      return [...previous, { kind: 'product', product, quantity: 1, ...(selectedColor ? { selectedColor } : {}) }];
    });
    setCartOpen(true);
  };
  const addFlower = (stem: CustomBouquetStem) => {
    if (stem.availableStock < 1) return;
    setCart((previous) => {
      const key = `flower-${stem.id}`;
      const found = previous.find((line) => cartLineKey(line) === key);
      if (found) return previous.map((line) => cartLineKey(line) === key ? { ...line, quantity: Math.min(stem.availableStock, line.quantity + 1) } : line);
      return [...previous, { kind: 'flower', stem, quantity: 1 }];
    });
    setCartOpen(true);
  };
  const canIncreaseLine = (target: CartLine) => {
    if (target.kind === 'flower') return target.quantity < target.stem.availableStock;
    const productQuantity = cart.reduce((sum, line) => sum + (line.kind === 'product' && line.product.id === target.product.id ? line.quantity : 0), 0);
    return productQuantity < target.product.availableStock;
  };
  const adjustLine = (key: string, amount: number) => setCart((previous) => {
    const target = previous.find((line) => cartLineKey(line) === key);
    if (!target) return previous;
    if (amount > 0) {
      if (target.kind === 'product') {
        const productQuantity = previous.reduce((sum, line) => sum + (line.kind === 'product' && line.product.id === target.product.id ? line.quantity : 0), 0);
        if (productQuantity >= target.product.availableStock) return previous;
      } else if (target.quantity >= target.stem.availableStock) return previous;
    }
    return previous.flatMap((line) => cartLineKey(line) === key
      ? (line.quantity + amount > 0 ? [{ ...line, quantity: line.quantity + amount }] : [])
      : [line]);
  });
  return <div className="grain min-h-[100dvh] bg-[#f0e8d9] text-[#3a271b]">
    {!catalogOnly && splashState === 'visible' && <div className="store-loader fixed inset-0 z-[100] overflow-hidden bg-white" role="dialog" aria-modal="true" aria-label={t('Foli FLORA animated introduction')}>
      <iframe
        title={t('Foli FLORA animated introduction')}
        src={`${import.meta.env.BASE_URL}assets/foli-flora-drawing-motion.html`}
        className="h-full w-full border-0"
        onLoad={(event) => {
          const loaderDocument = event.currentTarget.contentDocument;
          loaderDocument?.getElementById('r')?.remove();
          if (loaderDocument) {
            const brandStyle = loaderDocument.createElement('style');
            brandStyle.textContent = `
              #enter {
                margin-top: 20px;
                padding: 14px 34px;
                border: 1px solid #c79b58;
                border-radius: 2px;
                background: #a94e36;
                color: #fff7ed;
                font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                font-size: 10px;
                font-weight: 500;
                letter-spacing: .18em;
                text-transform: uppercase;
                box-shadow: 0 8px 26px rgba(22, 13, 8, .24);
                animation: none;
                transition: transform .2s, background-color .2s, border-color .2s, box-shadow .2s;
              }
              #enter:hover {
                transform: translateY(-2px);
                border-color: #e4ca9d;
                background: #843b2a;
                box-shadow: 0 12px 28px rgba(22, 13, 8, .3);
              }
              #enter:focus-visible {
                outline: 2px solid #f4ead9;
                outline-offset: 4px;
              }
            `;
            loaderDocument.head.append(brandStyle);
          }
          loaderDocument?.getElementById('enter')?.addEventListener('click', () => {
            setEnterRequestedAt(Date.now());
          }, { once: true });
        }}
      />
      {enterRequestedAt !== null && <button
        type="button"
        aria-label={t('Skip animated introduction')}
        onClick={() => {
          hasShownStoreSplash = true;
          setSplashState('hidden');
        }}
        className="absolute bottom-6 left-1/2 z-[101] -translate-x-1/2 border border-[#c9b99e] bg-[#f0e8d9]/90 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[.18em] text-[#6b5140] transition-colors hover:bg-[#e3d6c5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a94e36]"
      >
        SKIP
      </button>}
    </div>}
    <Header cartCount={cartCount} onCart={() => setCartOpen(true)} overHero={!catalogOnly} />
    <main>
      {!catalogOnly && <section className={`flora-hero relative overflow-hidden text-[#f4ead9] ${splashState === 'hidden' ? 'hero-motion-ready' : ''}`}>
        <div className="hero-layout relative mx-auto grid max-w-[1440px] items-start gap-7 px-5 pb-10 pt-[118px] sm:px-10 sm:pt-[138px] lg:min-h-[690px] lg:grid-cols-[1fr_.92fr] lg:items-center lg:px-20 lg:py-16">
          <div className="hero-heading relative z-10 order-0 col-span-full">
            <div className="hero-eyebrow"><span className="hero-eyebrow-line" /><span className="hero-eyebrow-mark" /><p className="mono">{t('Real flowers, thoughtfully arranged')}</p></div>
            <h1 className="serif hero-title">{t('Give a little')}<br /><i className="hero-script">{t('wonder.')}</i></h1>
          </div>
          <div className="hero-copy relative z-10 order-2">
            <p className="hero-description">{t('Flowers, chocolate, and objects for the moment that deserves')} <i>{t('more than a delivery notification.')}</i></p>
            <div className="hero-actions">
              <button data-testid="button-explore-collection" type="button" onClick={() => navigate('/PRODUCTS')} className="hero-cta group inline-flex items-center justify-between gap-6">{t('Explore the collection')} <span className="hero-cta-arrow flex h-8 w-8 items-center justify-center rounded-full"><ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" /></span></button>
              <span className="hero-origin mono"><span className="hero-origin-mark" />{t('Composed by hand')} <span className="hero-origin-divider" /> {t('Algeria')}</span>
            </div>
          </div>
          <div className="hero-collage relative mx-auto order-1 w-full max-w-[560px]" aria-label={t('A glimpse of the Foli FLORA floral collection')}>
            <div className="hero-main-photo absolute overflow-hidden">
              <video src={heroFlowerBagVideo} autoPlay loop muted playsInline preload="metadata" poster={storefrontImageUrl('box-saffron.jpg')} aria-label={t('A flower arrangement being prepared by hand')} className="h-full w-full object-cover" />
            </div>
            <div className="hero-secondary-photo absolute overflow-hidden">
              <video src={heroFloralEditVideo} autoPlay loop muted playsInline preload="metadata" poster={storefrontImageUrl('bouquet-terracotta.jpg')} aria-label={t('A close view of a seasonal flower arrangement')} className="h-full w-full object-cover" />
            </div>
            {bouquetBuilderEnabled && <button type="button" onClick={() => document.getElementById('custom-bouquet')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })} className="hero-bouquet-cta">
              <span>{t('Build your bouquet')}</span>
              <Plus size={16} strokeWidth={1.6} aria-hidden="true" />
            </button>}
          </div>
        </div>
        <div className="overflow-hidden border-t border-[#98724b]/35 py-3 text-[#d2aa73]"><div className="marquee flex min-w-max items-center gap-10 whitespace-nowrap">{Array.from({ length: 2 }, (_, i) => <span key={i} className="mono text-[8px] uppercase tracking-[.3em]">{t('FOLI FLORA')} <i className="px-4 text-[#af4d28]">·</i> {t('FLOWERS WITH A MEMORY')} <i className="px-4 text-[#af4d28]">·</i> {t('COMPOSED BY HAND')}</span>)}</div></div>
      </section>}
      {!catalogOnly && productsQuery.data !== undefined && <FeaturedProducts products={bouquetProducts} onAdd={add} />}
      {!catalogOnly && <HeroMotionSequence />}
      {!catalogOnly && bouquetBuilderEnabled && <CustomBouquetBuilderFrame />}
      {catalogOnly && <section id="products" className="mx-auto max-w-[1440px] px-6 pb-20 pt-12 sm:px-10 sm:pb-24 sm:pt-14 lg:px-20">
        <div className="mb-10 space-y-8">
          <h1 className="serif text-[clamp(2.4rem,9vw,7rem)] font-bold uppercase leading-[.84] tracking-[-.035em] text-[#332218]">{t('The collection')}</h1>
          <div className="flex flex-wrap gap-2">{categories.map((category) => <button key={category} type="button" data-testid={`button-category-${category.toLowerCase().replaceAll(' ', '-')}`} onClick={() => setActiveCategory(category)} className={`shrink-0 border px-5 py-3 text-[10px] uppercase tracking-[.12em] transition-colors ${category === activeCategory ? 'border-[#3a271b] bg-[#3a271b] text-[#f6ecdd]' : 'border-[#c9b99e] text-[#685646] hover:border-[#a94e36]'}`}>{t(category)}</button>)}</div>
        </div>
        {collectionLoading ? <ProductSkeletons /> : productsQuery.isError ? <StoreError error={productsQuery.error} retry={() => void productsQuery.refetch()} /> : activeCategory === flowersCategory && stemsQuery.isError ? <StoreError error={stemsQuery.error} retry={() => void stemsQuery.refetch()} /> : visible.length || visibleStems.length ? <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{visible.map((product) => <ProductCard key={product.id} product={product} onAdd={add} />)}{visibleStems.map((stem) => <FlowerCard key={stem.id} stem={stem} onAdd={addFlower} />)}</div> : <div className="border border-dashed border-[#c9b99e] py-16 text-center"><p className="serif text-3xl italic">{activeCategory === 'All pieces' ? t('The next collection is taking shape.') : `${t(activeCategory)} ${t('is waiting for its first piece.')}`}</p><p className="mt-3 text-xs text-[#806955]">{t('Check back soon for the atelier’s current pieces.')}</p></div>}
      </section>}
      {!catalogOnly && <>
      <section id="atelier" className="bg-[#dfcfb8] text-[#332218]">
        <div className="mx-auto grid max-w-[1440px] items-center gap-12 px-6 py-20 sm:px-10 lg:grid-cols-[.8fr_1.2fr] lg:px-20 lg:py-28">
          <div className="relative mx-auto w-full max-w-[370px]">
            <div className="aspect-[.8] overflow-hidden rounded-[48%_48%_2%_2%/38%_38%_2%_2%] bg-[#8e4b2d]">
              <img src={storefrontImageUrl('atelier-bouquet-keepsake.jpg')} alt={t("A white rose and baby's breath arranged over a burgundy keepsake")} className="h-full w-full object-cover" />
            </div>
            <div className="absolute -bottom-5 -right-4 flex h-24 w-24 rotate-6 items-center justify-center rounded-full border border-[#a85230] bg-[#dfcfb8] text-center"><span className="serif text-lg italic leading-5">{t('slow flowers')}</span></div>
          </div>
          <div className="max-w-xl">
            <p className="mono mb-4 text-[9px] uppercase tracking-[.27em] text-[#a94e36]">{t('02 / Our point of view')}</p>
            <h2 className="serif text-5xl leading-[.9] sm:text-7xl">{t('Small gestures')}<br /><i className="text-[#a94e36]">{t('stay.')}</i></h2>
            <p className="mt-7 max-w-md text-[13px] leading-7 text-[#614b3b]">{t('Foli FLORA began at a long kitchen table, with an instinct for the things people hold onto: a ribbon, a scent, the card tucked behind a stem. Every piece is composed by hand, in the rhythm of the season.')}</p>
            <div className="mt-8 grid max-w-md grid-cols-2 gap-7 border-t border-[#b39b7d] pt-5">
              <div><p className="serif text-3xl">01</p><p className="mono mt-2 text-[8px] uppercase leading-4 tracking-[.14em] text-[#806955]">{t('Composed in small numbers')}</p></div>
              <div><p className="serif text-3xl">02</p><p className="mono mt-2 text-[8px] uppercase leading-4 tracking-[.14em] text-[#806955]">{t('Wrapped for the unwrapping')}</p></div>
            </div>
          </div>
        </div>
      </section>
      <section id="atelier-map" aria-label="MAPS" className="border-t border-[#c9b99e] bg-[#f0e8d9]">
        <div className="mx-auto max-w-[1440px] px-6 py-14 sm:px-10 sm:py-16 lg:px-20">
          <div className="mb-6 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <p className="mono text-[9px] uppercase tracking-[.24em] text-[#a94e36]">MAPS</p>
              <h2 className="serif mt-2 text-3xl text-[#332218] sm:text-4xl">Foli FLORA · Biskra</h2>
              <p className="mt-2 text-[11px] text-[#806955]">34.8466811 · 5.7060146</p>
            </div>
            <a href="https://www.google.com/maps/place/Foli+Flora+biskra/@34.8466811,5.7034343,17z/data=!3m1!4b1!4m6!3m5!1s0x12f50920b8da4369:0x8b33a09206deac5!8m2!3d34.8466811!4d5.7060146!16s%2Fg%2F11nxr0gbqv?authuser=0&entry=tts&g_ep=EgoyMDI2MTIwMi4wIOC7DCoASAFQAw%3D%3D&skid=f562e012-1f03-4714-9f4a-c9cdd0e01e79" target="_blank" rel="noopener noreferrer" className="group inline-flex w-fit items-center gap-3 border border-[#c9b99e] bg-[#dfcfb8] px-5 py-3 text-[10px] uppercase tracking-[.14em] text-[#594738] transition-colors hover:border-[#a94e36] hover:bg-[#e8dac5]">
              <MapPin size={16} aria-hidden="true" />{t('Open in Google Maps')}<ArrowRight size={13} aria-hidden="true" />
            </a>
          </div>
          <div className="overflow-hidden border border-[#c9b99e] bg-[#dfcfb8] shadow-[0_18px_50px_rgba(58,39,27,.08)]">
            <iframe
              title={t('Foli FLORA location map')}
              src="https://maps.google.com/maps?q=34.8466811%2C5.7060146&z=17&output=embed"
              className="block h-[320px] w-full border-0 sm:h-[420px] lg:h-[520px]"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-[1440px] gap-8 px-6 py-16 sm:px-10 md:grid-cols-[1fr_1fr] lg:px-20"><div><p className="mono text-[9px] uppercase tracking-[.2em] text-[#a94e36]">{t('A letter from the atelier')}</p><h2 className="serif mt-3 text-4xl">{t('A little note, when it matters.')}</h2><p className="mt-3 max-w-sm text-xs leading-6 text-[#806955]">{t('Every order is handled by a person in the flower room. Reach us directly for a thoughtful delivery or a particular occasion.')}</p></div><div className="flex flex-col justify-center border-t border-[#c9b99e] pt-5 md:border-l md:border-t-0 md:pl-8 md:pt-0"><p className="admin-kicker">{t('Store contact')}</p>{settingsQuery.isLoading ? <div className="mt-3 h-4 w-48 animate-pulse bg-[#e1d2bd]" /> : settingsQuery.isError ? <p className="mt-3 text-xs text-[#a94e36]">{t('Contact details are temporarily unavailable.')}</p> : <><p className="serif mt-3 text-2xl">{settingsQuery.data?.storeName}</p><a className="mt-2 w-fit text-xs text-[#a94e36] underline underline-offset-4" href={`mailto:${settingsQuery.data?.contactEmail}`}>{settingsQuery.data?.contactEmail}</a>{settingsQuery.data?.contactPhone && <a className="mt-2 w-fit text-xs text-[#685646]" href={`tel:${settingsQuery.data.contactPhone}`}>{settingsQuery.data.contactPhone}</a>}<p className="mt-3 text-[10px] text-[#887767]">{t('Delivery fee')} {money(settingsQuery.data?.deliveryFeeDzd ?? 0, locale)} · {t('prices in')} {settingsQuery.data?.currency || 'DZD'}</p></>}</div></section>
      </>}
    </main>
    <StoreFooter />
    {cartOpen && <div className="fixed inset-0 z-40">
      <button type="button" onClick={() => setCartOpen(false)} className="absolute inset-0 bg-[#241811]/45" aria-label={t('Close bag overlay')} />
      <aside className="cart-panel absolute right-0 top-0 flex h-full w-full max-w-[450px] flex-col bg-[#f5ecde] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#c9b99e] px-6 py-5">
          <div><p className="mono text-[9px] uppercase tracking-[.18em] text-[#a94e36]">{t('A selection')}</p><h2 className="serif mt-1 text-3xl">{t('Your bag')} <span className="text-[#a94e36]">({cartCount})</span></h2></div>
          <button type="button" onClick={() => setCartOpen(false)} className="p-2" aria-label={t('Close bag')}><X size={19} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {cart.length === 0 ? <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="serif text-4xl italic text-[#a94e36]">{t('A little room.')}</p>
            <p className="mt-3 text-xs text-[#806955]">{t('Your bag is ready for something thoughtful.')}</p>
            <button type="button" onClick={() => setCartOpen(false)} className="mt-6 border-b border-[#a94e36] pb-1 text-[9px] uppercase tracking-[.15em] text-[#a94e36]">{t('Browse flowers')}</button>
          </div> : <div className="space-y-5">{cart.map((line) => {
            const key = cartLineKey(line);
            const name = cartLineName(line);
            const image = line.kind === 'product' ? productImage(line.product) : '';
            return <div key={key} className="flex gap-4 border-b border-[#dbcdb9] pb-5">
              {image ? <img src={image} alt="" className="h-24 w-20 object-cover" /> : <div className="flex h-24 w-20 items-center justify-center bg-[#e1d2bd] text-[#a94e36]" style={line.kind === 'flower' ? { color: line.stem.color } : undefined}><Flower2 /></div>}
              <div className="min-w-0 flex-1"><div className="flex justify-between gap-3"><p className="serif text-xl">{name}</p><p className="mono text-[10px]">{money(cartLinePrice(line), locale)} {t('each')}</p></div>
                {line.kind === 'product' && line.selectedColor && <p className="mt-1 text-[10px] text-[#806955]">{t('Color')}: <ProductColorBadge color={line.selectedColor} /></p>}
                <div className="mt-4 flex items-center justify-between"><div className="flex items-center border border-[#c9b99e]">
                  <button type="button" onClick={() => adjustLine(key, -1)} data-testid={`button-decrease-${key}`} className="p-2" aria-label={t('Decrease {name}').replace('{name}', name)}><Minus size={12} /></button>
                  <span className="mono w-7 text-center text-[10px]">{line.quantity}</span>
                  <button type="button" disabled={!canIncreaseLine(line)} onClick={() => adjustLine(key, 1)} data-testid={`button-increase-${key}`} className="p-2 disabled:opacity-35" aria-label={t('Increase {name}').replace('{name}', name)}><Plus size={12} /></button>
                </div><button type="button" onClick={() => setCart((items) => items.filter((item) => cartLineKey(item) !== key))} data-testid={`button-remove-${key}`} className="text-[9px] uppercase tracking-[.1em] text-[#9a846e] hover:text-[#a94e36]">{t('Remove')}</button></div>
              </div>
            </div>;
          })}</div>}
        </div>
        {cart.length > 0 && <div className="border-t border-[#c9b99e] px-6 py-5"><p className="text-[10px] leading-5 text-[#806955]">{t('The atelier confirms the final total and delivery details with you before fulfillment.')}</p><button type="button" onClick={() => { setCartOpen(false); setCheckout(true); }} className="mt-4 flex w-full items-center justify-center gap-3 bg-[#a94e36] py-4 text-[10px] uppercase tracking-[.17em] text-[#fff7ed] hover:bg-[#843b2a]">{t('Continue to order')} <ArrowRight size={15} /></button></div>}
      </aside>
    </div>}
    {checkout && <Checkout lines={cart} onClose={() => setCheckout(false)} onSuccess={() => setCart([])} />}
  </div>;
}

function ProductPage() {
  const { t, locale } = useLocale();
  const { slug = '' } = useParams<{ slug: string }>();
  const query = useGetStoreProduct(slug);
  const [count, setCount] = useState(1);
  const [selectedColor, setSelectedColor] = useState<ProductColorId | null>(null);
  const [checkout, setCheckout] = useState(false);
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const product = query.data;
  const isPendingConfirmation = Boolean(product?.hasPendingReservation && product.availableStock <= 0);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    setCount(1);
    setSelectedColor(null);
    setZoomIndex(null);
  }, [slug]);
  return <div className="grain min-h-[100dvh] bg-[#f0e8d9] text-[#3a271b]"><Header />
    <main className="mx-auto max-w-[1280px] px-5 py-7 sm:px-9 sm:py-10 lg:px-16">
      <a href={`${basePath || ''}/PRODUCTS`} className="group mb-8 flex w-fit items-center gap-2 text-[9px] uppercase tracking-[.16em] text-[#806955] hover:text-[#a94e36]"><ArrowLeft size={14} /> {t('Back to the collection')}</a>
      {query.isLoading ? <div className="grid gap-8 lg:grid-cols-2"><div className="aspect-[.9] animate-pulse bg-[#e1d2bd]" /><div className="space-y-4"><div className="h-3 w-32 animate-pulse bg-[#e1d2bd]" /><div className="h-16 w-2/3 animate-pulse bg-[#e1d2bd]" /><div className="h-4 w-full animate-pulse bg-[#e1d2bd]" /></div></div> : query.isError || !product ? <StoreError error={query.error} retry={() => void query.refetch()} /> : <div className="grid gap-10 lg:grid-cols-[1.1fr_.9fr] lg:gap-16">
        <div className="grid grid-cols-2 gap-3">{product.images.length ? product.images.slice(0, 5).map((image, index) => <div key={`${image}-${index}`} className={`${index === 0 ? 'col-span-2 aspect-[1.08]' : 'aspect-[.85]'} store-image overflow-hidden`}><button type="button" onClick={() => setZoomIndex(index)} className="block h-full w-full cursor-zoom-in" aria-label={t('Enlarge image of {name}').replace('{name}', product.name)}><img className="h-full w-full object-cover" src={imageUrl(image)} alt={`${product.name} detail ${index + 1}`} /></button></div>) : <div className="col-span-2 flex aspect-[1.08] items-center justify-center bg-[#e1d2bd] text-[#a94e36]"><Flower2 size={52} strokeWidth={1} /></div>}</div>
         <div className="lg:sticky lg:top-28 lg:self-start"><p className="mono text-[9px] uppercase tracking-[.25em] text-[#a94e36]">{product.categoryName === 'Bouquet du jour' ? t('Bouquet du jour') : product.categoryName}</p><h1 className="serif mt-4 text-[clamp(3.5rem,7vw,6rem)] leading-[.85] tracking-[-.045em]">{product.name}</h1><p className="mt-7 max-w-md text-[13px] leading-7 text-[#806955]">{product.description}</p><div className="mt-8 flex items-end justify-between border-y border-[#c9b99e] py-5"><div><p className="mono text-[8px] uppercase tracking-[.17em] text-[#9a846e]">{t('Atelier price')}</p><p className="serif mt-1 text-3xl">{money(product.priceDzd, locale)}</p></div><p className="mono pb-1 text-[9px] uppercase tracking-[.12em] text-[#a94e36]">{isPendingConfirmation ? t('Awaiting atelier confirmation') : product.availableStock > 0 ? `${product.availableStock} ${t('available')}` : t('Unavailable')}</p></div>
           {product.colorSelectionEnabled && <div className="mt-6"><ProductColorPicker options={product.availableColors} value={selectedColor} onChange={setSelectedColor} /></div>}
           {product.availableStock > 0 && <><div className="mt-6 flex items-center justify-between"><span className="mono text-[9px] uppercase tracking-[.15em] text-[#594738]">{t('Quantity')}</span><div className="flex items-center border border-[#c9b99e]"><button type="button" aria-label={t('Reduce quantity')} className="p-3" disabled={count <= 1} onClick={() => setCount((current) => Math.max(1, current - 1))}><Minus size={13} /></button><span className="mono w-9 text-center text-[10px]">{count}</span><button type="button" aria-label={t('Add quantity')} className="p-3" disabled={count >= product.availableStock} onClick={() => setCount((current) => Math.min(product.availableStock, current + 1))}><Plus size={13} /></button></div></div><button type="button" disabled={product.colorSelectionEnabled && !selectedColor} onClick={() => setCheckout(true)} className="mt-7 flex w-full items-center justify-center gap-3 bg-[#a94e36] py-4 text-[10px] uppercase tracking-[.17em] text-[#fff7ed] transition-colors hover:bg-[#843b2a] disabled:cursor-not-allowed disabled:opacity-45">{t('Request this arrangement')} <ArrowRight size={15} /></button><p className="mt-3 text-center text-[10px] text-[#8b7967]">{t('No online payment. The atelier will confirm with you directly.')}</p></>}
          {product.availableStock <= 0 && <div className="mt-7 border border-[#c9b99e] p-4 text-center text-xs text-[#806955]">{t(isPendingConfirmation ? 'Reserved while the atelier reviews a customer request.' : 'This piece is between seasons. Please check back soon.')}</div>}
        </div>
      </div>}
    </main><StoreFooter className="mt-12" />
    {product && <ImageLightbox images={product.images.map(imageUrl)} title={product.name} index={zoomIndex} onIndexChange={setZoomIndex} />}
    {checkout && product && <Checkout lines={[{ kind: 'product', product, quantity: count, ...(selectedColor ? { selectedColor } : {}) }]} onClose={() => setCheckout(false)} onSuccess={() => setCount(1)} />}
  </div>;
}

function SignInPage() {
  const { t } = useLocale();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch(apiUrl('/api/admin/auth/login'), {
        method: 'POST',
        credentials: apiCredentials(),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Sign-in failed.');
      const sessionResponse = await fetch(apiUrl('/api/admin/auth/session'), {
        credentials: apiCredentials(),
        cache: 'no-store',
      });
      const session = await sessionResponse.json().catch(() => ({})) as { authenticated?: boolean };
      if (!sessionResponse.ok || !session.authenticated) {
        throw new Error('The server could not confirm the sign-in. Please try again.');
      }
      setPassword('');
      queryClient.setQueryData(['admin-session'], session);
      setLocation('/admin', { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return <div className="relative flex min-h-[100dvh] flex-col items-center justify-center bg-[#f0e8d9] px-4 py-10">
    <div className="absolute right-4 top-4"><LanguageSwitcher /></div>
    <a href={`${basePath || ''}/`} className="mb-7 serif text-3xl">Foli <i className="text-[#a94e36]">FLORA</i></a>
    <section className="w-full max-w-md border border-[#e1d7c8] bg-[#fbf8f1] p-6 shadow-sm sm:p-9">
      <p className="mono text-[9px] uppercase tracking-[.22em] text-[#a94e36]">{t('Owner sign in')}</p>
      <h1 className="serif mt-3 text-3xl">{t('Admin access')}</h1>
      <p className="mt-2 text-xs leading-5 text-[#776858]">{t('Enter the shared admin password to manage the store.')}</p>
      <form className="mt-7 space-y-4" onSubmit={submit}>
        <input type="text" name="username" value="store-owner" autoComplete="username" readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
        <label className="block">
          <span className="admin-label">{t('Password')}</span>
          <input className="admin-input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required autoFocus />
        </label>
        {error && <p className="text-xs text-[#a94e36]" role="alert">{t(error)}</p>}
        <button className="admin-button admin-button-primary w-full justify-center" type="submit" disabled={submitting}>
          {submitting ? <LoaderCircle className="animate-spin" size={14} /> : null}
          {t(submitting ? 'Signing in…' : 'Sign in')}
        </button>
      </form>
    </section>
  </div>;
}
function ProtectedAdmin() {
  const session = useQuery({
    queryKey: ['admin-session'],
    queryFn: async () => {
      const response = await fetch(apiUrl('/api/admin/auth/session'), { credentials: apiCredentials() });
      if (!response.ok) throw new Error('Could not check admin session.');
      return response.json() as Promise<{ authenticated: boolean }>;
    },
    retry: false,
    staleTime: 30_000,
  });
  if (session.isLoading) return <div className="flex min-h-[100dvh] items-center justify-center bg-[#f1ede4]"><div className="w-48 space-y-3"><div className="skeleton-line h-5 w-28" /><div className="skeleton-line h-24 w-full" /></div></div>;
  if (!session.data?.authenticated) return <Redirect to="/sign-in" />;
  return <AdminApp />;
}
function HomeRedirect() {
  return <PublicHome />;
}
function AppRoutes() {
  return <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <Switch>
          <Route path="/" component={HomeRedirect} />
          <Route path="/PRODUCTS" component={HomeRedirect} />
          <Route path="/product/:slug" component={ProductPage} />
          <Route path="/admin/*?" component={ProtectedAdmin} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={() => <Redirect to="/sign-in" />} />
          <Route component={NotFound} />
        </Switch>
      </ErrorBoundary>
      <Toaster />
    </QueryClientProvider>;
}

const queryClient = new QueryClient();
function App() {
  return <LocaleProvider><TooltipProvider><WouterRouter base={basePath}><AppRoutes /></WouterRouter></TooltipProvider></LocaleProvider>;
}

export default App;
