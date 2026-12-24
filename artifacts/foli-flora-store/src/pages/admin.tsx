import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { BrowserQRCodeReader } from '@zxing/browser';
import {
  Archive, ArrowDownToLine, ArrowUpRight, Boxes, Check, CircleAlert,
  Flower2, FolderOpen, ImagePlus, LayoutDashboard, LoaderCircle, LogOut, Mail, Menu,
  Package, Phone, Plus, QrCode as QrCodeIcon, RefreshCw, Search, Settings2, ShoppingBasket, Trash2, Video, X,
} from 'lucide-react';
import { LanguageSwitcher, useLocale } from '@/lib/locale';
import type { Locale } from '@/lib/locale';
import { ProductColorBadge, ProductColorOptionsSelector } from '@/components/product-color-picker';
import type { ProductColorId } from '@/lib/product-colors';
import { AdminBouquetBuilderPage } from '@/pages/admin-bouquet-builder';
import { apiCredentials, apiUrl } from '@/lib/api-url';
import {
  getGetAdminDashboardQueryKey, getGetStoreSettingsQueryKey, getListAdminProductsQueryKey,
  getListAdminCustomBouquetStemsQueryKey, getListCategoriesQueryKey, getListCustomBouquetStemsQueryKey, getListOrdersQueryKey, getListStockMovementsQueryKey, getListStoreProductsQueryKey,
  useAdjustProductStock, useArchiveProduct, useCreateCategory, useCreateProduct,
  useArchiveCustomBouquetStem, useCreateCustomBouquetStem, useUpdateCustomBouquetStem,
  useDeleteCategory, useGetAdminDashboard, useListAdminProducts, useListCategories,
  useAdjustCustomBouquetStemStock, useListAdminCustomBouquetStems, useGetStoreSettings, useListOrders, useListStockMovements, useRequestProductImageUpload, useUpdateCategory,
  useUpdateOrderDeliveryDate, useUpdateOrderStatus, useUpdateProduct, useUpdateStoreSettings,
  useRequestHeroVideoUpload,
} from '@workspace/api-client-react';
import type {
  AdminCustomBouquetStem, AdminProduct, Category, CategoryInput, Order, OrderStatus, ProductInput, StoreSettings,
  StoreSettingsInput, CustomBouquetStemInput, CustomBouquetStemUpdate, HeroVideoUploadInput, HeroVideoUpload,
} from '@workspace/api-client-react';

const money = (amount: number, locale: Locale) => `${Math.round(amount).toLocaleString(`${locale}-DZ`)} ${locale === 'ar' ? 'دج' : 'DA'}`;
const readableDate = (date?: string, locale: Locale = 'en') => date ? new Intl.DateTimeFormat(`${locale}-DZ`, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date)) : '—';
function phoneCallHref(phone: string): string | null {
  const dialString = phone
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[^\d+]/g, '')
    .replace(/(?!^)\+/g, '');
  return /\d/.test(dialString) ? `tel:${dialString}` : null;
}
const statusNames: Record<string, string> = {
  pending: 'Awaiting review', confirmed: 'Confirmed', rejected: 'Rejected', preparing: 'Preparing',
  ready: 'Ready for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
};
const orderNext: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['delivered', 'cancelled'],
};

function statusClass(status: string) { return `status-pill status-${status}`; }
function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useLocale();
  const message = error instanceof Error ? error.message : t('The request could not be completed.');
  const forbidden = /403|forbidden/i.test(message);
  const unauthorized = /401|unauthorized/i.test(message);
  return <div className="admin-panel flex flex-col items-start gap-3 p-6 sm:flex-row sm:items-center">
    <CircleAlert className="mt-0.5 shrink-0 text-[#a94e36]" size={18} />
    <div className="flex-1"><p className="text-sm">{t(forbidden ? 'This request could not be verified.' : unauthorized ? 'Your admin session has expired. Sign in again.' : 'We could not load this information.')}</p><p className="mt-1 text-xs text-[#897869]">{t(forbidden || unauthorized ? 'Sign in with the store password.' : message)}</p></div>
    <button className="admin-button" onClick={retry} type="button"><RefreshCw size={14} /> {t('Try again')}</button>
  </div>;
}
function LoadingRows({ rows = 4 }: { rows?: number }) {
  const { t } = useLocale();
  return <div className="space-y-3 p-5" aria-label={t('Loading')}><div className="skeleton-line h-4 w-32" />{Array.from({ length: rows }, (_, i) => <div className="skeleton-line h-11 w-full" key={i} />)}</div>;
}
function EmptyState({ title, copy }: { title: string; copy: string }) {
  const { t } = useLocale();
  return <div className="flex flex-col items-center justify-center px-6 py-16 text-center"><span className="mb-4 flex h-12 w-12 items-center justify-center border border-[#dfd2c0] text-[#a94e36]"><Flower2 size={20} strokeWidth={1.3} /></span><h3 className="serif text-2xl">{t(title)}</h3><p className="mt-2 max-w-sm text-xs leading-5 text-[#887767]">{t(copy)}</p></div>;
}
function PageHeading({ eyebrow, title, text, action }: { eyebrow: string; title: string; text: string; action?: ReactNode }) {
  const { t } = useLocale();
  return <div className="mb-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="admin-kicker mb-2">{t(eyebrow)}</p><h1 className="serif text-4xl leading-none tracking-tight sm:text-5xl">{t(title)}</h1><p className="mt-3 max-w-xl text-xs leading-5 text-[#847363]">{t(text)}</p></div>{action}</div>;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  const { t } = useLocale();
  return <label className="block"><span className="admin-label">{t(label)}</span>{children}</label>;
}
function Overlay({ children, onClose, title }: { children: ReactNode; onClose: () => void; title: string }) {
  const { t } = useLocale();
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#241811]/55 p-3 pt-8 sm:items-center sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="admin-modal my-auto w-full max-w-2xl border border-[#ded2c0] bg-[#f8f4ec] shadow-[0_24px_80px_rgba(39,25,15,.25)]" role="dialog" aria-modal="true" aria-label={t(title)}>
      {children}
    </section>
  </div>;
}
function OverlayHeading({ label, onClose }: { label: string; onClose: () => void }) {
  const { t } = useLocale();
  return <div className="flex items-center justify-between border-b border-[#e1d7c8] px-5 py-4 sm:px-7"><h2 className="serif text-2xl">{t(label)}</h2><button type="button" className="p-2 text-[#806d5c] hover:text-[#a94e36]" aria-label={t('Close')} onClick={onClose}><X size={18} /></button></div>;
}

const navigation = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/products', label: 'Products', icon: Package },
  { href: '/admin/categories', label: 'Categories', icon: FolderOpen },
  { href: '/admin/orders', label: 'Orders', icon: ShoppingBasket },
  { href: '/admin/inventory', label: 'Inventory', icon: Boxes },
  { href: '/admin/bouquet-builder', label: 'Bouquet builder', icon: Flower2 },
  { href: '/admin/settings', label: 'Store settings', icon: Settings2 },
];

export function AdminApp() {
  const [path, setLocation] = useLocation();
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const [mobileNav, setMobileNav] = useState(false);
  useEffect(() => {
    setMobileNav(false);
  }, [path]);
  const active = navigation.find((item) => item.href === path) ?? navigation[0];
  const displayName = t('Store owner');
  async function handleSignOut() {
    try {
      await fetch(apiUrl('/api/admin/auth/logout'), { method: 'POST', credentials: apiCredentials() });
    } catch {
      // The local page still leaves the protected area if the server is unavailable.
    } finally {
      queryClient.clear();
      setLocation('/sign-in', { replace: true });
    }
  }
  return <div className="admin-shell min-h-[100dvh]">
    <aside data-mobile-open={mobileNav} className={`admin-mobile-sidebar fixed inset-y-0 ${locale === 'ar' ? 'right-0 left-auto' : 'left-0 right-auto'} z-40 flex w-[248px] flex-col bg-[#34271f] px-4 py-5 text-[#f2e8d8] transition-transform md:w-[228px]`}>
      <Link href="/" className="mb-9 flex items-center gap-3 px-2" onClick={() => setMobileNav(false)}><span className="flex h-9 w-9 items-center justify-center border border-[#8d6248] text-[#dfad72]"><Flower2 size={18} /></span><span><strong className="serif block text-[21px] font-normal leading-none">Foli FLORA</strong><small className="mono mt-1 block text-[8px] uppercase tracking-[.2em] text-[#bba890]">Atelier / Algeria</small></span></Link>
      <p className="mono mb-3 px-3 text-[8px] uppercase tracking-[.22em] text-[#917965]">{t('Shop desk')}</p>
      <nav className="space-y-1" aria-label={t('Owner navigation')} onClickCapture={(event) => {
        if ((event.target as HTMLElement).closest('a')) setMobileNav(false);
      }}>{navigation.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMobileNav(false)} className="admin-nav-link" aria-current={path === href ? 'page' : undefined}><Icon size={16} strokeWidth={1.6} /><span>{t(label)}</span></Link>)}</nav>
      <div className="mt-auto border-t border-[#59483b] pt-4">
        <Link href="/" className="admin-nav-link"><ArrowUpRight size={16} /><span>{t('View public shop')}</span></Link>
        <div className="mt-5 flex items-center gap-3 px-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#dfc8a6] font-serif text-sm text-[#34271f]">{displayName.slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1 truncate text-[11px] text-[#e5d7c5]">{displayName}</span><button type="button" aria-label={t('Sign out')} title={t('Sign out')} onClick={() => void handleSignOut()} className="p-1 text-[#bba890] hover:text-white"><LogOut size={15} /></button></div>
      </div>
    </aside>
    {mobileNav && <button type="button" className="fixed inset-0 z-30 bg-[#241811]/45 md:hidden" onClick={() => setMobileNav(false)} aria-label={t('Close navigation')} />}
    <div className={`min-h-[100dvh] ${locale === 'ar' ? 'md:pr-[228px]' : 'md:pl-[228px]'}`}>
      <header className="sticky top-0 z-20 flex h-[62px] items-center justify-between border-b border-[#e1d7c8] bg-[#f8f4ec]/95 px-4 backdrop-blur sm:px-7">
        <div className="flex items-center gap-3"><button className="p-2 md:hidden" aria-label={t('Open navigation')} onClick={() => setMobileNav(true)} type="button"><Menu size={18} /></button><span className="admin-kicker hidden sm:inline">{t('Foli FLORA / Owner desk')}</span><span className="serif text-xl sm:hidden">Foli FLORA</span></div>
        <div className="flex items-center gap-3"><LanguageSwitcher /><span className="hidden items-center gap-2 text-[10px] text-[#776654] sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-[#6d8d6f]" /> {t('Store workspace')}</span><span className="h-7 w-7 rounded-full border border-[#dfd2c0] bg-[#e9ddcc] text-center text-[10px] leading-7">{displayName.slice(0, 1).toUpperCase()}</span></div>
      </header>
      <main className="mx-auto max-w-[1420px] px-4 py-6 sm:px-7 sm:py-8 lg:px-10">
        {path === '/admin' && <OverviewPage />}
        {path === '/admin/products' && <ProductsPage />}
        {path === '/admin/categories' && <CategoriesPage />}
        {path === '/admin/orders' && <OrdersPage />}
        {path === '/admin/inventory' && <InventoryPage />}
        {path === '/admin/bouquet-builder' && <AdminBouquetBuilderPage />}
        {path === '/admin/settings' && <SettingsPage />}
      </main>
    </div>
  </div>;
}

function OverviewPage() {
  const { t, locale } = useLocale();
  const query = useGetAdminDashboard();
  const summary = query.data;
  if (query.isLoading) return <><PageHeading eyebrow="Today at the atelier" title="A clear start." text="Your shop, ready for the day." /><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="admin-panel p-5"><div className="skeleton-line h-3 w-24" /><div className="skeleton-line mt-6 h-8 w-16" /></div>)}</div><div className="admin-panel mt-6"><LoadingRows /></div></>;
  if (query.isError || !summary) return <><PageHeading eyebrow="Today at the atelier" title="A clear start." text="Your shop, ready for the day." /><ErrorState error={query.error} retry={() => void query.refetch()} /></>;
  const metrics = [
    { label: 'To review', value: summary.pendingOrders, detail: 'orders awaiting a decision', tint: 'text-[#a94e36]' },
    { label: 'Confirmed', value: summary.confirmedOrders, detail: 'orders in the workflow', tint: 'text-[#55765f]' },
    { label: 'Active pieces', value: summary.activeProducts, detail: 'available in your shop', tint: 'text-[#64584c]' },
    { label: 'Low stock', value: summary.lowStockProducts, detail: 'items to check today', tint: 'text-[#a27831]' },
  ];
  return <div className="reveal">
    <PageHeading eyebrow={new Intl.DateTimeFormat(`${locale}-DZ`, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())} title="A clear start." text="A working view of what needs you, and what is already moving." action={<Link href="/admin/orders" className="admin-button admin-button-primary">{t('Review orders')} <ArrowUpRight size={14} /></Link>} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{metrics.map((metric, i) => <div key={metric.label} className="admin-panel p-5" style={{ animationDelay: `${i * 60}ms` }}><p className="admin-kicker">{t(metric.label)}</p><p className={`serif mt-5 text-4xl ${metric.tint}`}>{metric.value}</p><p className="mt-1 text-[10px] text-[#887767]">{t(metric.detail)}</p></div>)}</div>
    <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_.75fr]">
      <section className="admin-panel">
        <div className="flex items-center justify-between border-b border-[#e6ddcf] px-5 py-4"><div><p className="admin-kicker">{t('Latest activity')}</p><h2 className="serif mt-1 text-2xl">{t('Recent orders')}</h2></div><Link href="/admin/orders" className="text-[10px] uppercase tracking-[.12em] text-[#a94e36]">{t('All orders')} <ArrowUpRight className="ml-1 inline" size={12} /></Link></div>
        {summary.recentOrders.length ? <div className="overflow-x-auto"><table className="admin-table w-full min-w-[560px] text-left"><thead><tr>{['Order', 'Customer', 'Placed', 'Amount', 'Status'].map((th) => <th key={th} className="px-5 py-3">{t(th)}</th>)}</tr></thead><tbody>{summary.recentOrders.slice(0, 6).map((order) => <tr key={order.id}><td className="px-5 py-3 text-xs font-semibold">{order.orderNumber}</td><td className="px-5 py-3 text-xs">{order.customerName}</td><td className="px-5 py-3 text-[10px] text-[#867363]">{readableDate(order.createdAt, locale)}</td><td className="px-5 py-3 text-xs">{money(order.totalDzd, locale)}</td><td className="px-5 py-3"><span className={statusClass(order.status)}>{t(statusNames[order.status])}</span></td></tr>)}</tbody></table></div> : <EmptyState title="No orders in the book" copy="New customer orders will appear here as soon as they arrive." />}
      </section>
      <div className="space-y-4">
        <section className="admin-panel bg-[#e7dbc8] p-5"><p className="admin-kicker">{t('Today’s sales')}</p><p className="serif mt-5 text-4xl">{money(summary.salesTodayDzd, locale)}</p><p className="mt-2 text-[10px] text-[#806d5c]">{t('Confirmed order value for today')}</p></section>
        <Link href="/admin/inventory" className="admin-panel flex items-start gap-4 p-5 transition-colors hover:border-[#bb866b]"><span className="flex h-9 w-9 items-center justify-center bg-[#f0e5d5] text-[#a94e36]"><Boxes size={17} /></span><span className="flex-1"><span className="admin-kicker">{t('Keep an eye on stems')}</span><span className="serif mt-1 block text-xl">{t('Inventory desk')}</span><span className="mt-1 block text-[10px] text-[#887767]">{t('Review movement and make an adjustment.')}</span></span><ArrowUpRight size={15} /></Link>
      </div>
    </div>
  </div>;
}

type ProductDraft = {
  name: string; slug: string; categoryId: string; sku: string; description: string;
  priceDzd: string; stockOnHand: string; isActive: boolean; colorSelectionEnabled: boolean; availableColors: ProductColorId[]; images: string[];
};
const blankProduct = (): ProductDraft => ({ name: '', slug: '', categoryId: '', sku: '', description: '', priceDzd: '', stockOnHand: '0', isActive: true, colorSelectionEnabled: false, availableColors: [], images: [] });
function slugify(value: string) { return value.toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function storageAsset(url: string) {
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/$/, '')}/${url.replace(/^\/+/, '')}`;
}

function QrScannerModal({
  products,
  onClose,
  onProductFound,
}: {
  products: AdminProduct[];
  onClose: () => void;
  onProductFound: (product: AdminProduct) => void;
}) {
  const { t } = useLocale();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState('Allow camera access and point it at a product QR code.');

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    let controls: { stop: () => void } | undefined;
    const reader = new BrowserQRCodeReader();

    reader.decodeFromVideoDevice(undefined, video, (result, _error, scannerControls) => {
      controls = scannerControls;
      if (!result || stopped) return;
      try {
        const scanned = new URL(result.getText(), window.location.origin);
        const parts = scanned.pathname.split('/').filter(Boolean);
        const productIndex = parts.lastIndexOf('product');
        const slug = productIndex >= 0 ? decodeURIComponent(parts[productIndex + 1] ?? '') : '';
        const product = products.find((item) => item.slug === slug);
        if (!product) {
          setStatus('This QR code does not match a product in the current catalog.');
          return;
        }
        stopped = true;
        scannerControls.stop();
        onProductFound(product);
      } catch {
        setStatus('Could not read that QR code. Try again with a clear product code.');
      }
    }).then((scannerControls) => {
      controls = scannerControls;
      if (stopped) scannerControls.stop();
    }).catch(() => {
      setStatus('Camera access is unavailable. Check browser permissions and try again.');
    });

    return () => {
      stopped = true;
      controls?.stop();
    };
  }, [onProductFound, products]);

  return <Overlay title="Scan a product QR code" onClose={onClose}>
    <OverlayHeading label="Find a product by QR" onClose={onClose} />
    <div className="space-y-4 px-5 py-5 sm:px-7">
      <div className="overflow-hidden border border-[#d8cbb9] bg-[#211a16]">
        <video ref={videoRef} className="aspect-video w-full object-cover" autoPlay muted playsInline />
      </div>
      <p className="text-xs leading-5 text-[#776858]" role="status">{t(status)}</p>
      <button type="button" className="admin-button w-full" onClick={onClose}>{t('Close scanner')}</button>
    </div>
  </Overlay>;
}

function ProductsPage() {
  const { t, locale } = useLocale();
  const client = useQueryClient();
  const [includeArchived, setIncludeArchived] = useState(false);
  const productQuery = useListAdminProducts(includeArchived ? { includeArchived: true } : undefined);
  const categoriesQuery = useListCategories();
  const createProduct = useCreateProduct();
  const updateProduct = useUpdateProduct();
  const archiveProduct = useArchiveProduct();
  const uploadRequest = useRequestProductImageUpload();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<ProductDraft>(blankProduct());
  const [formError, setFormError] = useState('');
  const [qrProduct, setQrProduct] = useState<AdminProduct | null>(null);
  const [qrImage, setQrImage] = useState('');
  const [busyUpload, setBusyUpload] = useState(false);
  const [qrError, setQrError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [productActionError, setProductActionError] = useState('');
  const products = productQuery.data ?? [];
  const bouquetCategory = categoriesQuery.data?.find((category) => category.slug === 'bouquet-du-jour' || category.name === 'Bouquet du jour');
  const shown = useMemo(() => products.filter((product) => `${product.name} ${product.categoryName} ${product.sku ?? ''}`.toLowerCase().includes(search.toLowerCase())), [products, search]);
  const invalidate = () => Promise.all([
    client.invalidateQueries({ queryKey: getListAdminProductsQueryKey() }),
    client.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }),
    client.invalidateQueries({ queryKey: getListStoreProductsQueryKey() }),
  ]);
  function openForm(product?: AdminProduct, categoryId?: number) {
    setEditing(product ?? null); setFormError('');
    setFormOpen(true);
    setDraft(product ? { name: product.name, slug: product.slug, categoryId: String(product.categoryId), sku: product.sku ?? '', description: product.description, priceDzd: String(product.priceDzd), stockOnHand: String(product.stockOnHand), isActive: product.isActive, colorSelectionEnabled: product.colorSelectionEnabled, availableColors: [...(product.availableColors ?? [])], images: [...product.images] } : { ...blankProduct(), categoryId: categoryId ? String(categoryId) : '' });
  }
  function openBouquetForm() {
    if (!bouquetCategory) return;
    setProductActionError('');
    openForm(undefined, bouquetCategory.id);
  }
  async function uploadImages(fileList?: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    setFormError('');
    if (draft.images.length + files.length > 10) { setFormError(t('You can add up to 10 product images.')); return; }
    if (files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) { setFormError(t('Choose a JPG, PNG, or WebP image.')); return; }
    if (files.some((file) => file.size > 10 * 1024 * 1024)) { setFormError(t('Images must be 10 MB or smaller.')); return; }
    setBusyUpload(true);
    try {
      for (const file of files) {
        const response = await uploadRequest.mutateAsync({ data: { name: file.name, size: file.size, contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp' } });
        const uploadParameters = (response as typeof response & {
          uploadParameters?: Record<string, string | number>;
        }).uploadParameters;
        let result: Response;
        if (uploadParameters) {
          const form = new FormData();
          form.append('file', file);
          for (const [key, value] of Object.entries(uploadParameters)) form.append(key, String(value));
          result = await fetch(response.uploadURL, { method: 'POST', body: form });
        } else {
          result = await fetch(response.uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
        }
        const uploaded = await result.json().catch(() => ({})) as {
          secure_url?: string;
          error?: { message?: string };
        };
        if (!result.ok) throw new Error(uploaded.error?.message || `Image upload failed (${result.status}).`);
        const imageUrl = uploaded.secure_url ?? response.imageUrl;
        setDraft((current) => ({ ...current, images: [...current.images, imageUrl].slice(0, 10) }));
      }
    } catch (error) { setFormError(t(error instanceof Error ? error.message : 'Image upload failed.')); }
    finally { setBusyUpload(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setFormError('');
    if (!draft.categoryId) { setFormError(t('Choose a category before saving.')); return; }
    if (draft.colorSelectionEnabled && draft.availableColors.length === 0) { setFormError(t('Select at least one color to enable this option.')); return; }
    const fields = {
      categoryId: Number(draft.categoryId), slug: draft.slug.trim(), sku: draft.sku.trim() || null,
      name: draft.name.trim(), description: draft.description.trim(), priceDzd: Number(draft.priceDzd),
      images: draft.images, isActive: draft.isActive, colorSelectionEnabled: draft.colorSelectionEnabled, availableColors: draft.availableColors,
    };
    if (!Number.isFinite(fields.priceDzd) || fields.priceDzd < 0 || !fields.name || !fields.slug) { setFormError(t('Add a name, URL slug, and valid price.')); return; }
    if (editing) {
      updateProduct.mutate({ id: editing.id, data: fields }, { onSuccess: () => { void invalidate(); setFormOpen(false); }, onError: (e) => setFormError(t(e.message)) });
    } else {
      createProduct.mutate({ data: { ...fields, stockOnHand: Math.max(0, Number(draft.stockOnHand)) } }, { onSuccess: () => { void invalidate(); setFormOpen(false); }, onError: (e) => setFormError(t(e.message)) });
    }
  }
  async function showQr(product: AdminProduct) {
    setQrProduct(product); setQrImage(''); setQrError('');
    try { setQrImage(await QRCode.toDataURL(`${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/product/${encodeURIComponent(product.slug)}`, { width: 520, margin: 2, color: { dark: '#34241d', light: '#fbf8f1' } })); }
    catch { setQrError('The QR code could not be generated.'); }
  }
  function downloadQr() {
    if (!qrImage || !qrProduct) return;
    const anchor = document.createElement('a'); anchor.href = qrImage; anchor.download = `foli-flora-${qrProduct.slug}-qr.png`; anchor.click();
  }
  function doArchive(product: AdminProduct) {
    if (!window.confirm(t('Archive “{name}”? It will leave the public catalog but order history stays intact.', { name: product.name }))) return;
    setProductActionError('');
    archiveProduct.mutate({ id: product.id }, { onSuccess: () => void invalidate(), onError: (e) => setProductActionError(t(e.message)) });
  }
  const errorQuery = productQuery.isError ? productQuery : categoriesQuery.isError ? categoriesQuery : null;
  return <div>
      <PageHeading eyebrow="Catalog / working list" title="Products" text="Keep the public edit current. Stock changes are recorded in the inventory desk." action={<div className="flex flex-wrap items-start gap-2"><button type="button" className="admin-button" onClick={() => setScannerOpen(true)}><QrCodeIcon size={14} /> {t('Scan QR')}</button><div className="flex flex-col gap-2"><button type="button" className="admin-button" onClick={openBouquetForm} disabled={!bouquetCategory}><Flower2 size={14} /> {t('New ready bouquet')}</button><Link href="/admin/inventory#flower-stem-inventory" data-testid="link-admin-flowers-inventory" className="admin-button"><Flower2 size={14} /> {t('Flowers')}</Link></div><button type="button" className="admin-button admin-button-primary" onClick={() => openForm()}><Plus size={15} /> {t('New product')}</button></div>} />
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <label className="relative block w-full sm:max-w-sm"><Search className="absolute left-3 top-3 text-[#9a8877]" size={15} /><input className="admin-input pl-9" placeholder={t('Find a product or SKU')} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <label className="flex items-center gap-2 text-[11px] text-[#776858]"><input type="checkbox" checked={includeArchived} onChange={(event) => { setIncludeArchived(event.target.checked); }} className="accent-[#a94e36]" /> {t('Include archived')}</label>
    </div>
    {productActionError && <p className="mb-4 border border-[#d9b5a5] bg-[#f4e7e1] p-3 text-xs text-[#944b3c]" role="alert">{productActionError}</p>}
    {errorQuery && <ErrorState error={errorQuery.error} retry={() => void errorQuery.refetch()} />}
    {!errorQuery && (productQuery.isLoading || categoriesQuery.isLoading) && <div className="admin-panel"><LoadingRows /></div>}
    {!errorQuery && !productQuery.isLoading && <div className="admin-panel overflow-hidden">
      {shown.filter((item) => includeArchived || item.isActive).length === 0 ? <EmptyState title="No products to show" copy={search ? 'Try a different name or SKU.' : 'Add a first piece to bring the public catalog to life.'} /> : <div className="overflow-x-auto"><table className="admin-table w-full min-w-[800px] text-left"><thead><tr>{['Piece', 'Category', 'Price', 'Available', 'State', 'Actions'].map((v) => <th key={v} className="px-4 py-3">{t(v)}</th>)}</tr></thead><tbody>{shown.filter((item) => includeArchived || item.isActive).map((product) => <tr key={product.id}><td className="px-4 py-3"><div className="flex items-center gap-3"><div className="store-image h-11 w-10 overflow-hidden">{product.images[0] && <img className="h-full w-full object-cover" src={storageAsset(product.images[0])} alt="" />}</div><div><p className="text-xs font-semibold">{product.name}</p><p className="mt-1 text-[10px] text-[#917e6b]">{product.sku || product.slug}</p></div></div></td><td className="px-4 py-3 text-xs">{product.categoryName}</td><td className="px-4 py-3 text-xs">{money(product.priceDzd, locale)}</td><td className="px-4 py-3 text-xs"><span className={product.availableStock <= 3 ? 'text-[#a94e36]' : ''}>{product.availableStock}</span><span className="ml-1 text-[9px] text-[#8e7c6c]">{t('available')}</span></td><td className="px-4 py-3"><span className={`status-pill ${product.isActive ? 'status-ready' : 'status-cancelled'}`}>{t(product.isActive ? 'Live' : 'Archived')}</span></td><td className="px-4 py-3"><div className="flex items-center gap-1"><button className="admin-button !min-h-8 !px-2.5" type="button" onClick={() => openForm(product)}>{t('Edit')}</button><button className="admin-button !min-h-8 !px-2.5" type="button" onClick={() => void showQr(product)} aria-label={t('View QR for {name}').replace('{name}', product.name)}>QR</button>{product.isActive && <button className="admin-button !min-h-8 !px-2.5 text-[#a94e36]" type="button" onClick={() => doArchive(product)} disabled={archiveProduct.isPending} aria-label={t('Archive {name}').replace('{name}', product.name)}><Archive size={13} /></button>}</div></td></tr>)}</tbody></table></div>}
    </div>}
    {formOpen && <Overlay title={editing?.name ?? 'New product'} onClose={() => setFormOpen(false)}>
      <OverlayHeading label={editing ? 'Edit product' : 'New product'} onClose={() => setFormOpen(false)} />
      <form className="space-y-4 px-5 py-5 sm:px-7" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Product name"><input className="admin-input" required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value, slug: editing ? draft.slug : slugify(e.target.value) })} /></Field><Field label="URL slug"><input className="admin-input" required value={draft.slug} onChange={(e) => setDraft({ ...draft, slug: slugify(e.target.value) })} /></Field></div>
        <div className="grid gap-4 sm:grid-cols-3"><Field label="Category"><select className="admin-input" required value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}><option value="">{t('Select category')}</option>{(categoriesQuery.data ?? []).filter((category) => category.isActive).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field><Field label="Price (DZD)"><input className="admin-input" type="number" min="0" step="1" required value={draft.priceDzd} onChange={(e) => setDraft({ ...draft, priceDzd: e.target.value })} /></Field><Field label="SKU (optional)"><input className="admin-input" value={draft.sku} onChange={(e) => setDraft({ ...draft, sku: e.target.value })} /></Field></div>
        {!editing && <Field label="Starting stock"><input className="admin-input" type="number" min="0" step="1" value={draft.stockOnHand} onChange={(e) => setDraft({ ...draft, stockOnHand: e.target.value })} /></Field>}
        <Field label="Description"><textarea rows={4} className="admin-input resize-y" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
        <Field label="Color selection"><div className="inline-flex rounded border border-[#d8cbb9] p-1" role="group" aria-label={t('Color selection')}>
          {[{ value: true, label: 'Enable' }, { value: false, label: 'Off' }].map((option) => <button key={option.label} type="button" aria-pressed={draft.colorSelectionEnabled === option.value} onClick={() => setDraft({ ...draft, colorSelectionEnabled: option.value })} className={`min-w-20 px-4 py-2 text-xs transition-colors ${draft.colorSelectionEnabled === option.value ? 'bg-[#3a271b] text-white' : 'text-[#776858] hover:bg-[#eee5d9]'}`}>{t(option.label)}</button>)}
        </div>{draft.colorSelectionEnabled && <div className="mt-3"><ProductColorOptionsSelector value={draft.availableColors} onChange={(availableColors) => setDraft({ ...draft, availableColors })} /></div>}</Field>
         <div><div className="mb-2 flex items-center justify-between"><span className="admin-label mb-0">{t('Product images · up to 10')}</span><label className={`admin-button cursor-pointer ${busyUpload ? 'opacity-50' : ''}`}><ImagePlus size={14} />{t(busyUpload ? 'Uploading…' : 'Upload images')}<input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" multiple disabled={busyUpload || draft.images.length >= 10} onChange={(e) => { void uploadImages(e.currentTarget.files); e.currentTarget.value = ''; }} /></label></div>
           {draft.images.length ? <div className="grid grid-cols-4 gap-2">{draft.images.map((image, index) => <div className="relative aspect-square overflow-hidden bg-[#e7dbc8]" key={`${image}-${index}`}><img src={storageAsset(image)} alt={t('Product image {number}').replace('{number}', String(index + 1))} className="h-full w-full object-cover" /><button type="button" aria-label={t('Remove image')} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center bg-[#33251d]/80 text-white" onClick={() => setDraft({ ...draft, images: draft.images.filter((_, i) => i !== index) })}><X size={13} /></button></div>)}</div> : <p className="border border-dashed border-[#d8cbb9] p-4 text-center text-[10px] text-[#927f6d]">{t('No images yet. Upload at least one image for a stronger catalog listing.')}</p>}
        </div>
         <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} className="accent-[#a94e36]" /> {t('Publish in public catalog')}</label>
        {formError && <p className="text-xs text-[#a94e36]" role="alert">{formError}</p>}
         <div className="flex justify-end gap-2 border-t border-[#e5dacb] pt-4"><button type="button" className="admin-button" onClick={() => setFormOpen(false)}>{t('Cancel')}</button><button type="submit" className="admin-button admin-button-primary" disabled={createProduct.isPending || updateProduct.isPending || busyUpload}>{(createProduct.isPending || updateProduct.isPending) && <LoaderCircle size={14} className="animate-spin" />}{t(editing ? 'Save product' : 'Create product')}</button></div>
      </form>
    </Overlay>}
     {qrProduct && <Overlay title="Product QR code" onClose={() => setQrProduct(null)}><OverlayHeading label="Public product QR" onClose={() => setQrProduct(null)} /><div className="grid gap-6 px-5 py-6 sm:grid-cols-[1fr_1.3fr] sm:px-7"><div className="flex aspect-square items-center justify-center border border-[#e2d8ca] bg-[#fbf8f1] p-4">{qrImage ? <img src={qrImage} className="h-full w-full" alt={t('QR code linking to {name}').replace('{name}', qrProduct.name)} /> : qrError ? <p className="text-xs text-[#a94e36]">{t(qrError)}</p> : <LoaderCircle className="animate-spin text-[#a94e36]" />}</div><div className="flex flex-col justify-center"><p className="admin-kicker">{t('Scan to open the public page')}</p><h3 className="serif mt-2 text-3xl">{qrProduct.name}</h3><p className="mt-3 break-all text-[11px] text-[#887767]">{`${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/product/${qrProduct.slug}`}</p><button type="button" disabled={!qrImage} onClick={downloadQr} className="admin-button admin-button-primary mt-6 w-fit"><ArrowDownToLine size={14} /> {t('Download PNG')}</button></div></div></Overlay>}
    {scannerOpen && <QrScannerModal products={products} onClose={() => setScannerOpen(false)} onProductFound={(product) => { setScannerOpen(false); openForm(product); }} />}
  </div>;
}

function CategoriesPage() {
  const { t } = useLocale();
  const client = useQueryClient();
  const query = useListCategories();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();
  const [editing, setEditing] = useState<Category | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const editingCoreCategory = editing?.name === 'Bouquet du jour' || editing?.slug === 'bouquet-du-jour';
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: getListCategoriesQueryKey() }), client.invalidateQueries({ queryKey: getListAdminProductsQueryKey() })]);
  function start(category?: Category) { setEditing(category ?? null); setName(category?.name ?? ''); setSlug(category?.slug ?? ''); setDescription(category?.description ?? ''); setActive(category?.isActive ?? true); setError(''); setOpen(true); }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    const input: CategoryInput = { name: name.trim(), slug: slugify(slug), description: description.trim() };
    if (!input.name || !input.slug) { setError(t('Name and URL slug are required.')); return; }
    const done = () => { void refresh(); setOpen(false); };
    if (editing) updateCategory.mutate({ id: editing.id, data: { ...input, isActive: active } }, { onSuccess: done, onError: (e) => setError(t(e.message)) });
    else createCategory.mutate({ data: input }, { onSuccess: done, onError: (e) => setError(t(e.message)) });
  }
  function remove(category: Category) {
    if (!window.confirm(`${t('Delete the “{name}” category?', { name: category.name })} ${t('Categories in use may be protected by the store.')}`)) return;
    setActionError('');
    deleteCategory.mutate({ id: category.id }, { onSuccess: () => void refresh(), onError: (e) => setActionError(t(e.message)) });
  }
  return <div><PageHeading eyebrow="Catalog / organization" title="Categories" text="Group the edit in a way that makes sense to customers." action={<button className="admin-button admin-button-primary" type="button" onClick={() => start()}><Plus size={14} /> {t('New category')}</button>} />
    <p className="mb-4 mt-2 text-xs leading-5 text-[#887767]">{t('Bouquet du jour is a built-in category. Add and manage its ready bouquets from Products.')}</p>
    {actionError && <p className="mb-4 border border-[#d9b5a5] bg-[#f4e7e1] p-3 text-xs text-[#944b3c]" role="alert">{actionError}</p>}
    {query.isLoading ? <div className="admin-panel"><LoadingRows rows={3} /></div> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : <div className="admin-panel overflow-hidden">{query.data?.length ? <div className="overflow-x-auto"><table className="admin-table w-full min-w-[650px] text-left"><thead><tr>{['Category', 'Slug', 'Description', 'State', 'Actions'].map((item) => <th key={item} className="px-5 py-3">{t(item)}</th>)}</tr></thead><tbody>{query.data.map((category) => {
      const isCoreCategory = category.name === 'Bouquet du jour' || category.slug === 'bouquet-du-jour';
      return <tr key={category.id}><td className="px-5 py-4 text-xs font-semibold">{category.name === 'Bouquet du jour' ? t('Bouquet du jour') : category.name}{isCoreCategory && <span className="ml-2 status-pill status-ready">{t('Core category')}</span>}</td><td className="px-5 py-4 text-[10px] text-[#897869]">/{category.slug}</td><td className="max-w-sm px-5 py-4 text-xs text-[#776858]">{category.description || '—'}</td><td className="px-5 py-4"><span className={`status-pill ${category.isActive ? 'status-ready' : 'status-cancelled'}`}>{t(category.isActive ? 'Active' : 'Hidden')}</span></td><td className="px-5 py-4"><div className="flex gap-2"><button type="button" className="admin-button !min-h-8" onClick={() => start(category)}>{t('Edit')}</button><button type="button" className="admin-button !min-h-8 text-[#a94e36]" disabled={deleteCategory.isPending || isCoreCategory} onClick={() => remove(category)}>{t('Delete')}</button></div></td></tr>;
    })}</tbody></table></div> : <EmptyState title="No categories yet" copy="Make the first category to give your collection a clear shape." />}</div>}
    {open && <Overlay title={editing ? 'Edit category' : 'Create category'} onClose={() => setOpen(false)}><OverlayHeading label={editing ? 'Edit category' : 'New category'} onClose={() => setOpen(false)} /><form className="space-y-4 p-5 sm:p-7" onSubmit={save}><Field label="Category name"><input className="admin-input" required value={name} readOnly={editingCoreCategory} onChange={(e) => { setName(e.target.value); if (!editing) setSlug(slugify(e.target.value)); }} /></Field><Field label="URL slug"><input className="admin-input" required value={slug} readOnly={editingCoreCategory} onChange={(e) => setSlug(slugify(e.target.value))} /></Field><Field label="Description"><textarea className="admin-input resize-y" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>{editing && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={active} disabled={editingCoreCategory} onChange={(e) => setActive(e.target.checked)} className="accent-[#a94e36]" /> {t('Visible in catalog')}</label>}{error && <p className="text-xs text-[#a94e36]" role="alert">{error}</p>}<div className="flex justify-end gap-2 border-t border-[#e5dacb] pt-4"><button type="button" className="admin-button" onClick={() => setOpen(false)}>{t('Cancel')}</button><button type="submit" className="admin-button admin-button-primary" disabled={createCategory.isPending || updateCategory.isPending}>{t('Save category')}</button></div></form></Overlay>}
  </div>;
}

function OrdersPage() {
  const { t, locale } = useLocale();
  const client = useQueryClient();
  const [filter, setFilter] = useState<OrderStatus | 'all'>('all');
  const [selected, setSelected] = useState<Order | null>(null);
  const [deliveryDateDraft, setDeliveryDateDraft] = useState('');
  const [message, setMessage] = useState('');
  const query = useListOrders(filter === 'all' ? undefined : { status: filter });
  const statusMutation = useUpdateOrderStatus();
  const deliveryDateMutation = useUpdateOrderDeliveryDate();
  const invalidate = () => Promise.all([client.invalidateQueries({ queryKey: getListOrdersQueryKey() }), client.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }), client.invalidateQueries({ queryKey: getListAdminProductsQueryKey() }), client.invalidateQueries({ queryKey: getListStockMovementsQueryKey() })]);
  const states: Array<OrderStatus | 'all'> = ['all', 'pending', 'confirmed', 'preparing', 'ready', 'delivered', 'rejected', 'cancelled'];
  function change(order: Order, status: OrderStatus) {
    const action = `${t(statusNames[status])} ${t('order')} ${order.orderNumber}`;
    if ((status === 'rejected' || status === 'cancelled') && !window.confirm(t('Are you sure you want to {action}?', { action }))) return;
    setMessage('');
    statusMutation.mutate({ id: order.id, data: { status } }, { onSuccess: (updated) => { void invalidate(); setSelected(updated); }, onError: (e) => setMessage(t(e.message)) });
  }
  function saveDeliveryDate() {
    if (!selected) return;
    setMessage('');
    deliveryDateMutation.mutate(
      { id: selected.id, data: { deliveryDate: deliveryDateDraft || null } },
      { onSuccess: (updated) => { void invalidate(); setSelected(updated); setDeliveryDateDraft(updated.deliveryDate ?? ''); }, onError: (error) => setMessage(t(error.message)) },
    );
  }
  return <div><PageHeading eyebrow="Customer care / order book" title="Orders" text="Review each request, confirm the details, and move it through preparation and delivery." />
    <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-2">{states.map((state) => <button key={state} type="button" onClick={() => setFilter(state)} className={`shrink-0 border px-3 py-2 text-[9px] uppercase tracking-[.12em] ${filter === state ? 'border-[#34241d] bg-[#34241d] text-[#f8f4ec]' : 'border-[#ded2c0] text-[#7f6d5c] hover:border-[#a94e36]'}`}>{state === 'all' ? t('All orders') : t(statusNames[state])}</button>)}</div>
    {query.isLoading ? <div className="admin-panel"><LoadingRows rows={5} /></div> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : <div className="admin-panel overflow-hidden">{query.data?.length ? <div className="overflow-x-auto"><table className="admin-table w-full min-w-[970px] text-left"><thead><tr>{['Order', 'Customer', 'Pieces', 'Received', 'Delivery date', 'Total', 'Status', 'Review'].map((head) => <th key={head} className="px-4 py-3">{t(head)}</th>)}</tr></thead><tbody>{query.data.map((order) => { const priorityDate = order.deliveryDate ?? order.scheduledDate; const callHref = phoneCallHref(order.customerPhone); return <tr key={order.id}><td className="px-4 py-4 text-xs font-semibold">{order.orderNumber}</td><td className="px-4 py-4"><p className="text-xs">{order.customerName}</p>{callHref ? <a href={callHref} aria-label={`${t('Call customer')} ${order.customerPhone}`} className="mt-1 block w-fit text-[10px] text-[#8c7967] underline decoration-transparent underline-offset-2 hover:text-[#a94e36] hover:decoration-current">{order.customerPhone}</a> : <p className="mt-1 text-[10px] text-[#8c7967]">{order.customerPhone}</p>}</td><td className="px-4 py-4 text-xs">{order.items.reduce((count, item) => count + item.quantity, 0)} {t('items')}</td><td className="px-4 py-4 text-[10px] text-[#8c7967]">{readableDate(order.createdAt, locale)}</td><td className="px-4 py-4 text-xs">{priorityDate ? readableDate(priorityDate, locale) : t('Not scheduled')}</td><td className="px-4 py-4 text-xs">{money(order.totalDzd, locale)}</td><td className="px-4 py-4"><span className={statusClass(order.status)}>{t(statusNames[order.status])}</span></td><td className="px-4 py-4"><button className="admin-button !min-h-8" type="button" onClick={() => { setSelected(order); setDeliveryDateDraft(order.deliveryDate ?? ''); setMessage(''); }}>{t('Open order')}</button></td></tr>; })}</tbody></table></div> : <EmptyState title="A quiet order book" copy="New customer orders appear here for review. Inventory is reserved when a customer submits." />}</div>}
    {selected && <Overlay title={t('Order {number}', { number: selected.orderNumber })} onClose={() => setSelected(null)}>
      <OverlayHeading label={t('Order {number}', { number: selected.orderNumber })} onClose={() => setSelected(null)} />
      <div className="grid gap-5 px-5 py-5 sm:grid-cols-[1fr_.85fr] sm:px-7">
        <div>
          <div className="flex items-center justify-between">
            <div><p className="admin-kicker">{t('Customer')}</p><h3 className="serif mt-1 text-2xl">{selected.customerName}</h3></div>
            <span className={statusClass(selected.status)}>{t(statusNames[selected.status])}</span>
          </div>
          <div className="mt-5 space-y-3 border-y border-[#e5dacb] py-4 text-xs">
            <p className="flex items-center gap-2"><Mail size={14} className="text-[#a94e36]" />{selected.customerEmail || t('No email provided')}</p>
            {phoneCallHref(selected.customerPhone)
              ? <a href={phoneCallHref(selected.customerPhone) ?? undefined} aria-label={`${t('Call customer')} ${selected.customerPhone}`} className="inline-flex items-center gap-2 text-[#a94e36] hover:underline"><Phone size={14} />{selected.customerPhone}</a>
              : <p>{selected.customerPhone}</p>}
            <p className="font-medium text-[#3a271b]">{t(selected.fulfillment === 'pickup' ? 'Pickup from atelier' : 'Delivery')}</p>
            <p className="leading-5 text-[#756554]">{selected.deliveryAddress}</p>
            {selected.scheduledDate && <p>{t('Requested date')}: {readableDate(selected.scheduledDate, locale)}</p>}
            <p>{t('Confirmed delivery date')}: {selected.deliveryDate ? readableDate(selected.deliveryDate, locale) : t('Not scheduled')}</p>
            {selected.customerMessage && <blockquote className="border-l-2 border-[#d6a768] pl-3 italic text-[#766252]">{selected.customerMessage}</blockquote>}
          </div>
          <p className="admin-kicker mt-5">{t('Items requested')}</p>
          <div className="mt-2 divide-y divide-[#e5dacb]">
            {selected.items.map((item, index) => <div className="py-3 text-xs" key={`${item.productName}-${index}`}>
              <div className="flex justify-between gap-3">
                <span>{item.productName} <span className="text-[#8d7b69]">× {item.quantity}</span></span>
                <span>{money(item.unitPriceDzd, locale)}</span>
              </div>
              {item.selectedColor && <p className="mt-2 text-[10px] text-[#756554]">{t('Color')}: <ProductColorBadge color={item.selectedColor} /></p>}
              {item.flowerDetails && <div className="mt-3 border-l-2 border-[#d6a768] pl-3 text-[10px] leading-5 text-[#756554]">
                {item.flowerDetails.stockReviewRequired && <p className="mb-2 font-semibold text-[#a94e36]" role="status">{t('Some requested stems are unavailable. Restock them before confirming this order.')}</p>}
                <p className="flex items-center gap-2">{t('Color')}: <span className="inline-block h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: item.flowerDetails.color }} /> {item.flowerDetails.name} · {item.flowerDetails.variety}</p>
              </div>}
              {item.customDetails && <div className="mt-3 border-l-2 border-[#d6a768] pl-3 text-[10px] leading-5 text-[#756554]">
                {item.customDetails.stockReviewRequired && <p className="mb-2 font-semibold text-[#a94e36]" role="status">{t('Some requested stems are unavailable. Restock them before confirming this order.')}</p>}
                <p>{t(item.customDetails.size)} · {t(item.customDetails.mode === 'pick' ? 'I choose my stems' : 'Florist’s choice')} · {t(item.customDetails.wrappingColor)} {t('wrapping')}</p>
                <p>{item.customDetails.stemCount} {t('stems')} · {t('Wrapping')} {money(item.customDetails.wrappingFeeDzd, locale)}</p>
                <ul className="mt-1">{item.customDetails.stems.map((stem) => <li key={stem.stemId}>{stem.name} · {stem.variety} × {stem.quantity} · {money(stem.unitPriceDzd, locale)} / {t('stem')}</li>)}</ul>
                {item.customDetails.floristNote && <p className="mt-2 italic">{t('Florist note')}: {item.customDetails.floristNote}</p>}
              </div>}
            </div>)}
          </div>
        </div>
        <div className="bg-[#efe5d6] p-4">
          <p className="admin-kicker">{t('Server total')}</p><p className="serif mt-2 text-3xl">{money(selected.totalDzd, locale)}</p>
          <p className="mt-1 text-[9px] text-[#8b7967]">{t('Prices and total are supplied by the store server.')}</p>
          <div className="mt-5 border-t border-[#d7c7b1] pt-4">
            <Field label="Confirmed delivery date"><input className="admin-input" type="date" value={deliveryDateDraft} onChange={(event) => setDeliveryDateDraft(event.target.value)} /></Field>
            <p className="mt-2 text-[9px] leading-4 text-[#8b7967]">{t('The customer requested date stays unchanged. Orders are prioritized by the nearest delivery date.')}</p>
            <button type="button" className="admin-button admin-button-primary mt-3 w-full" onClick={saveDeliveryDate} disabled={deliveryDateMutation.isPending || deliveryDateDraft === (selected.deliveryDate ?? '')}>
              {deliveryDateMutation.isPending && <LoaderCircle size={13} className="animate-spin" />}{t('Save delivery date')}
            </button>
          </div>
          <p className="admin-kicker mt-6">{t('Move order forward')}</p>
          <div className="mt-3 space-y-2">{(orderNext[selected.status] ?? []).map((status) => <button type="button" key={status} disabled={statusMutation.isPending} onClick={() => change(selected, status)} className={`admin-button w-full ${status === 'confirmed' || status === 'ready' || status === 'delivered' ? 'admin-button-primary' : ''}`}>{statusMutation.isPending && <LoaderCircle size={13} className="animate-spin" />}{status === 'confirmed' ? <Check size={14} /> : null}{t(statusNames[status])}</button>)}</div>
          {message && <p className="mt-3 text-[10px] text-[#a94e36]" role="alert">{t(message)}</p>}
        </div>
      </div>
    </Overlay>}
  </div>;
}

function InventoryPage() {
  const { t, locale } = useLocale();
  const client = useQueryClient();
  const productsQuery = useListAdminProducts();
  const movementQuery = useListStockMovements();
  const adjust = useAdjustProductStock();
  const [productId, setProductId] = useState('');
  const [desiredStock, setDesiredStock] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [filterProduct, setFilterProduct] = useState('');
  const [movementFilter, setMovementFilter] = useState('');
  const selectedProduct = (productsQuery.data ?? []).find((item) => item.id === Number(productId));
  const desiredCount = desiredStock === '' ? NaN : Number(desiredStock);
  const stockDelta = selectedProduct && Number.isInteger(desiredCount) ? desiredCount - selectedProduct.stockOnHand : NaN;
  const filteredMovements = (movementQuery.data ?? []).filter((item) => !movementFilter || item.movementType === movementFilter);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    if (!selectedProduct || !Number.isInteger(desiredCount) || desiredCount < 0 || !note.trim()) { setError(t('Choose a product, enter a whole stock count of zero or more, and add a reason.')); return; }
    if (desiredCount < selectedProduct.reservedStock) { setError(t('The stock count cannot be below {count} units already reserved for orders.', { count: selectedProduct.reservedStock })); return; }
    if (stockDelta === 0) { setError(t('The desired count matches current stock. No adjustment is needed.')); return; }
    adjust.mutate({ id: selectedProduct.id, data: { quantity: stockDelta, note: note.trim() } }, { onSuccess: () => { setDesiredStock(''); setNote(''); void Promise.all([client.invalidateQueries({ queryKey: getListAdminProductsQueryKey() }), client.invalidateQueries({ queryKey: getListStockMovementsQueryKey() }), client.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() })]); }, onError: (e) => setError(t(e.message)) });
  }
  const movements = ['all', 'restock', 'adjustment', 'reserved', 'sold', 'released'];
  return <div><PageHeading eyebrow="Stockroom / movement log" title="Inventory" text="Available stock already accounts for reservations. Record every manual change with a reason." />
    {productsQuery.isError ? <ErrorState error={productsQuery.error} retry={() => void productsQuery.refetch()} /> : productsQuery.isLoading ? <div className="admin-panel mb-5"><LoadingRows rows={2} /></div> : <>
      <div className="mb-5 grid gap-4 xl:grid-cols-[.8fr_1.2fr]">
        <form className="admin-panel p-5 sm:p-6" onSubmit={submit}>
          <div className="mb-5"><p className="admin-kicker">{t('Manual stock movement')}</p><h2 className="serif mt-1 text-2xl">{t('Set stock count')}</h2></div>
          <div className="space-y-4">
            <Field label="Product"><select className="admin-input" value={productId} onChange={(e) => { setProductId(e.target.value); setDesiredStock(''); setError(''); }} required><option value="">{t('Select a product')}</option>{(productsQuery.data ?? []).filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name} — {item.stockOnHand} {t('On hand').toLowerCase()}</option>)}</select></Field>
            {selectedProduct && <div className="grid grid-cols-3 gap-2 border-y border-[#e5dacb] py-3 text-center"><div><p className="admin-kicker !text-[8px]">{t('On hand')}</p><p className="serif mt-1 text-xl">{selectedProduct.stockOnHand}</p></div><div><p className="admin-kicker !text-[8px]">{t('Reserved')}</p><p className="serif mt-1 text-xl text-[#9b6428]">{selectedProduct.reservedStock}</p></div><div><p className="admin-kicker !text-[8px]">{t('Available')}</p><p className="serif mt-1 text-xl">{selectedProduct.availableStock}</p></div></div>}
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Desired on-hand stock"><input className="admin-input" type="number" min={selectedProduct?.reservedStock ?? 0} step="1" value={desiredStock} onChange={(e) => { setDesiredStock(e.target.value); setError(''); }} required /></Field><div className="flex flex-col justify-center text-[10px] leading-4 text-[#887767]"><span>{t('Enter the final stock count, not the change.')}</span>{selectedProduct && Number.isInteger(stockDelta) && <strong className={`mt-1 ${stockDelta < 0 ? 'text-[#a94e36]' : 'text-[#55765f]'}`}>{t('Movement sent:')} {stockDelta > 0 ? '+' : ''}{stockDelta} {t('units')}</strong>}</div></div>
            <Field label="Required reason"><input className="admin-input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Fresh delivery, damaged stems, recount…')} required /></Field>
            {error && <p className="text-xs text-[#a94e36]" role="alert">{error}</p>}
            <button className="admin-button admin-button-primary w-full" type="submit" disabled={adjust.isPending || !selectedProduct || !Number.isInteger(stockDelta) || stockDelta === 0 || desiredCount < (selectedProduct?.reservedStock ?? 0)}>{adjust.isPending && <LoaderCircle size={14} className="animate-spin" />}{t('Save stock count')}</button>
          </div>
        </form>
        <section className="admin-panel overflow-hidden"><div className="flex items-center justify-between border-b border-[#e5dacb] px-5 py-4"><div><p className="admin-kicker">{t('Current levels')}</p><h2 className="serif mt-1 text-2xl">{t('Available to promise')}</h2></div><Boxes size={18} className="text-[#a94e36]" /></div><div className="overflow-x-auto"><table className="admin-table w-full min-w-[450px] text-left"><thead><tr>{['Product', 'On hand', 'Reserved', 'Available'].map((x) => <th key={x} className="px-4 py-3">{t(x)}</th>)}</tr></thead><tbody>{(productsQuery.data ?? []).filter((item) => item.isActive).map((item) => <tr key={item.id}><td className="px-4 py-3 text-xs font-medium">{item.name}</td><td className="px-4 py-3 text-xs">{item.stockOnHand}</td><td className="px-4 py-3 text-xs text-[#9b6428]">{item.reservedStock}</td><td className="px-4 py-3 text-xs font-semibold">{item.availableStock}</td></tr>)}</tbody></table></div></section>
      </div>
    </>}
    <CustomStemInventoryPanel />
    <section className="admin-panel overflow-hidden"><div className="flex flex-col justify-between gap-3 border-b border-[#e5dacb] px-5 py-4 sm:flex-row sm:items-center"><div><p className="admin-kicker">{t('Every change, accounted for')}</p><h2 className="serif mt-1 text-2xl">{t('Stock movement history')}</h2></div><div className="flex gap-2"><select className="admin-input !w-auto !py-2 text-[10px]" value={filterProduct} onChange={(e) => { setFilterProduct(e.target.value); }}><option value="">{t('All products')}</option>{(productsQuery.data ?? []).map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select><select className="admin-input !w-auto !py-2 text-[10px]" value={movementFilter} onChange={(e) => setMovementFilter(e.target.value)}>{movements.map((type) => <option key={type} value={type}>{type === 'all' ? t('All movements') : t(type)}</option>)}</select></div></div>
    {movementQuery.isLoading ? <LoadingRows rows={4} /> : movementQuery.isError ? <div className="p-4"><ErrorState error={movementQuery.error} retry={() => void movementQuery.refetch()} /></div> : <div className="overflow-x-auto"><table className="admin-table w-full min-w-[760px] text-left"><thead><tr>{['When', 'Product', 'Movement', 'Quantity', 'Order / note'].map((x) => <th key={x} className="px-4 py-3">{t(x)}</th>)}</tr></thead><tbody>{filteredMovements.filter((item) => !filterProduct || String(item.productId) === filterProduct).map((item) => <tr key={item.id}><td className="px-4 py-3 text-[10px] text-[#8c7967]">{readableDate(item.createdAt, locale)}</td><td className="px-4 py-3 text-xs">{item.productName}</td><td className="px-4 py-3"><span className="status-pill status-preparing">{t(item.movementType)}</span></td><td className={`px-4 py-3 text-xs font-semibold ${item.quantity < 0 ? 'text-[#a94e36]' : 'text-[#55765f]'}`}>{item.quantity > 0 ? '+' : ''}{item.quantity}</td><td className="max-w-[280px] px-4 py-3 text-[10px] text-[#786858]">{item.orderId ? `${t('Order #')}${item.orderId} · ` : ''}{item.note || '—'}</td></tr>)}</tbody></table>{filteredMovements.length === 0 && <EmptyState title="No movement records" copy="Reservations, sales, releases, and your manual adjustments will be recorded here." />}</div>}
    </section>
  </div>;
}

type StemDraft = {
  name: string;
  variety: string;
  category: CustomBouquetStemInput['category'];
  unitPriceDzd: string;
  color: string;
  stockOnHand: string;
  imageUrls: string[];
};
const blankStemDraft = (): StemDraft => ({
  name: '', variety: '', category: 'other', unitPriceDzd: '500', color: '#9db99a', stockOnHand: '0', imageUrls: [],
});

function CustomStemInventoryPanel() {
  const { t, locale } = useLocale();
  const client = useQueryClient();
  const query = useListAdminCustomBouquetStems();
  const adjust = useAdjustCustomBouquetStemStock();
  const create = useCreateCustomBouquetStem();
  const update = useUpdateCustomBouquetStem();
  const archive = useArchiveCustomBouquetStem();
  const uploadRequest = useRequestProductImageUpload();
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [includeArchived, setIncludeArchived] = useState(false);
  const [editing, setEditing] = useState<AdminCustomBouquetStem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<StemDraft>(blankStemDraft());
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyUpload, setBusyUpload] = useState(false);
  const [deletingStemId, setDeletingStemId] = useState<string | null>(null);
  const stems = (query.data ?? []).filter((stem) => includeArchived || stem.isActive);

  function invalidateStems() {
    return Promise.all([
      client.invalidateQueries({ queryKey: getListAdminCustomBouquetStemsQueryKey() }),
      client.invalidateQueries({ queryKey: getListCustomBouquetStemsQueryKey() }),
    ]);
  }

  function openForm(stem?: AdminCustomBouquetStem) {
    setEditing(stem ?? null);
    setFormError('');
    setDraft(stem ? {
      name: stem.name,
      variety: stem.variety,
      category: stem.category,
      unitPriceDzd: String(stem.unitPriceDzd),
      color: stem.color,
      stockOnHand: String(stem.stockOnHand),
      imageUrls: stem.imageUrls?.length ? [...stem.imageUrls] : stem.imageUrl ? [stem.imageUrl] : [],
    } : blankStemDraft());
    setFormOpen(true);
  }

  async function uploadStemImages(files?: FileList | null) {
    const selected = Array.from(files ?? []);
    if (!selected.length) return;
    const availableSlots = 10 - draft.imageUrls.length;
    if (selected.length > availableSlots) {
      setFormError(t('Each flower can have up to 10 photos. You can add {count} more.', { count: availableSlots }));
      return;
    }
    if (selected.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
      setFormError(t('Choose JPG, PNG, or WebP photos.'));
      return;
    }
    if (selected.some((file) => file.size > 10 * 1024 * 1024)) {
      setFormError(t('Each image must be 10 MB or smaller.'));
      return;
    }
    setBusyUpload(true);
    setFormError('');
    const imageUrls = [...draft.imageUrls];
    try {
      for (const file of selected) {
        const response = await uploadRequest.mutateAsync({
          data: { name: file.name, size: file.size, contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp' },
        });
        const uploadParameters = (response as typeof response & {
          uploadParameters?: Record<string, string | number>;
        }).uploadParameters;
        let result: Response;
        if (uploadParameters) {
          const form = new FormData();
          form.append('file', file);
          for (const [key, value] of Object.entries(uploadParameters)) form.append(key, String(value));
          result = await fetch(response.uploadURL, { method: 'POST', body: form });
        } else {
          result = await fetch(response.uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
        }
        const uploaded = await result.json().catch(() => ({})) as {
          secure_url?: string;
          error?: { message?: string };
        };
        if (!result.ok) throw new Error(uploaded.error?.message || `Image upload failed (${result.status}).`);
        imageUrls.push(uploaded.secure_url ?? response.imageUrl);
        setDraft((current) => ({ ...current, imageUrls: [...imageUrls] }));
      }
    } catch (error) {
      setFormError(t(error instanceof Error ? error.message : 'Image upload failed.'));
    } finally {
      setBusyUpload(false);
    }
  }

  function saveStem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    const unitPriceDzd = Number(draft.unitPriceDzd);
    const stockOnHand = Number(draft.stockOnHand);
    if (!draft.name.trim() || !draft.variety.trim() || !/^#[0-9a-fA-F]{6}$/.test(draft.color)
      || !Number.isSafeInteger(unitPriceDzd) || unitPriceDzd < 0
      || !Number.isSafeInteger(stockOnHand) || stockOnHand < 0) {
      setFormError(t('Enter a name, variety, valid hex color, and whole non-negative price and stock.'));
      return;
    }
    if (editing && stockOnHand < editing.reservedStock) {
      setFormError(t('Stock cannot be lower than the quantity reserved for pending orders.'));
      return;
    }
    const fields = {
      name: draft.name.trim(),
      variety: draft.variety.trim(),
      category: draft.category,
      unitPriceDzd,
      color: draft.color.toLowerCase(),
      stockOnHand,
      imageUrl: draft.imageUrls[0] ?? null,
      imageUrls: draft.imageUrls,
    };
    const onSuccess = () => {
      void invalidateStems();
      setFormOpen(false);
    };
    if (editing) update.mutate({ id: editing.id, data: fields }, { onSuccess, onError: (error) => setFormError(t(error.message)) });
    else create.mutate({ data: fields }, { onSuccess, onError: (error) => setFormError(t(error.message)) });
  }

  async function permanentlyDelete(stem: AdminCustomBouquetStem) {
    if (!window.confirm(t('Delete the flower “{name}” permanently? Open orders and order history will be protected.', { name: `${stem.name} · ${stem.variety}` }))) return;
    setActionError('');
    setDeletingStemId(stem.id);
    try {
      const response = await fetch(apiUrl(`/api/admin/custom-bouquet/stems/${encodeURIComponent(stem.id)}/permanent`), {
        method: 'DELETE',
        credentials: apiCredentials(),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || t('The request could not be completed.'));
      }
      await invalidateStems();
    } catch (error) {
      setActionError(t(error instanceof Error ? error.message : 'The request could not be completed.'));
    } finally {
      setDeletingStemId(null);
    }
  }

  useEffect(() => {
    if (window.location.hash !== '#flower-stem-inventory') return;
    window.requestAnimationFrame(() => document.getElementById('flower-stem-inventory')?.scrollIntoView({ behavior: 'smooth' }));
  }, []);

  function save(stem: AdminCustomBouquetStem, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const stockOnHand = Number(counts[stem.id] ?? stem.stockOnHand);
    if (!Number.isInteger(stockOnHand) || stockOnHand < stem.reservedStock) {
      setErrors((previous) => ({ ...previous, [stem.id]: t('Stock cannot be lower than the quantity reserved for pending orders.') }));
      return;
    }
    setErrors((previous) => ({ ...previous, [stem.id]: '' }));
    adjust.mutate({ id: stem.id, data: { stockOnHand } }, {
      onSuccess: () => { void invalidateStems(); },
      onError: (error) => setErrors((previous) => ({ ...previous, [stem.id]: t(error.message) })),
    });
  }

  return <section id="flower-stem-inventory" className="admin-panel mb-6 overflow-hidden scroll-mt-24">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5dacb] px-5 py-4">
      <div><p className="admin-kicker">{t('Custom bouquets')}</p><h2 className="serif mt-1 text-2xl">{t('Flower stem inventory')}</h2></div>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[10px] text-[#776858]"><input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)} className="accent-[#a94e36]" />{t('Include archived')}</label>
        <button type="button" className="admin-button admin-button-primary" onClick={() => openForm()}><Plus size={14} />{t('Add flower')}</button>
      </div>
    </div>
    <p className="border-b border-[#e5dacb] px-5 py-3 text-[10px] leading-5 text-[#887767]">{t('Available stems are reserved when an order is submitted. Requests with shortages still arrive for review; restock before confirming them.')}</p>
    {actionError && <p className="border-b border-[#e5dacb] px-5 py-3 text-xs text-[#a94e36]" role="alert">{t(actionError)}</p>}
    {query.isLoading ? <LoadingRows rows={5} /> : query.isError ? <div className="p-5"><ErrorState error={query.error} retry={() => void query.refetch()} /></div> : stems.length === 0 ? <EmptyState title="No flower varieties to show" copy="Add a flower variety to make it available in the public collection." /> : <div className="grid gap-px bg-[#e5dacb] sm:grid-cols-2">
      {stems.map((stem) => {
        const desired = counts[stem.id] ?? String(stem.stockOnHand);
        const available = stem.stockOnHand - stem.reservedStock;
        return <form key={stem.id} onSubmit={(event) => save(stem, event)} className="bg-[#fbf8f1] p-4">
          <div className="flex items-start gap-3">
            {(stem.imageUrls?.[0] ?? stem.imageUrl)
              ? <img src={stem.imageUrls?.[0] ?? stem.imageUrl ?? ''} alt="" className="mt-1 h-10 w-10 shrink-0 rounded-full border border-black/10 object-cover" />
              : <span className="mt-1 h-7 w-7 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: stem.color }} />}
            <div className="min-w-0 flex-1"><p className="text-xs font-medium">{stem.name} · {stem.variety}</p><p className="mt-1 text-[10px] text-[#887767]">{money(stem.unitPriceDzd, locale)} / {t('stem')}</p><span className={`status-pill mt-2 ${stem.isActive ? 'status-ready' : 'status-cancelled'}`}>{t(stem.isActive ? 'Live' : 'Archived')}</span></div>
            <div className="flex flex-wrap gap-1"><button type="button" className="admin-button !min-h-8 !px-2.5" onClick={() => openForm(stem)}>{t('Edit')}</button>{stem.isActive ? <button type="button" className="admin-button !min-h-8 !px-2.5 text-[#a94e36]" onClick={() => { if (!window.confirm(t('Archive “{name}”? It will leave the public flowers and bouquet builder. Existing orders stay unchanged.', { name: stem.name }))) return; setActionError(''); archive.mutate({ id: stem.id }, { onSuccess: () => void invalidateStems(), onError: (error) => setActionError(error.message) }); }} disabled={archive.isPending}><Archive size={13} /></button> : <button type="button" className="admin-button !min-h-8 !px-2.5" onClick={() => update.mutate({ id: stem.id, data: { isActive: true } }, { onSuccess: () => void invalidateStems(), onError: (error) => setActionError(error.message) })} disabled={update.isPending}>{t('Restore')}</button>}<button type="button" className="admin-button !min-h-8 !px-2.5 text-[#a94e36]" onClick={() => void permanentlyDelete(stem)} disabled={deletingStemId === stem.id} aria-label={t('Delete permanently')} title={t('Delete permanently')}><Trash2 size={13} /></button></div>
          </div>
          {stem.isActive && <><div className="mt-4 grid grid-cols-3 gap-2 border-y border-[#e5dacb] py-3 text-center">
            <div><p className="admin-kicker !text-[8px]">{t('On hand')}</p><p className="serif mt-1 text-lg">{stem.stockOnHand}</p></div>
            <div><p className="admin-kicker !text-[8px]">{t('Reserved')}</p><p className="serif mt-1 text-lg text-[#9b6428]">{stem.reservedStock}</p></div>
            <div><p className="admin-kicker !text-[8px]">{t('Available')}</p><p className="serif mt-1 text-lg">{available}</p></div>
          </div>
          <div className="mt-3 flex items-end gap-2">
            <Field label="New on-hand count"><input className="admin-input" type="number" min={stem.reservedStock} step="1" value={desired} onChange={(event) => { setCounts((previous) => ({ ...previous, [stem.id]: event.target.value })); setErrors((previous) => ({ ...previous, [stem.id]: '' })); }} /></Field>
            <button type="submit" className="admin-button admin-button-primary mb-px" disabled={adjust.isPending || Number(desired) === stem.stockOnHand || Number(desired) < stem.reservedStock}>{t('Save')}</button>
          </div>
          {errors[stem.id] && <p className="mt-2 text-[10px] text-[#a94e36]" role="alert">{errors[stem.id]}</p>}</>}
        </form>;
      })}
    </div>}
    {formOpen && <Overlay title={editing ? 'Edit flower variety' : 'Add flower variety'} onClose={() => setFormOpen(false)}>
      <OverlayHeading label={editing ? 'Edit flower variety' : 'Add flower variety'} onClose={() => setFormOpen(false)} />
      <form className="space-y-4 px-5 py-5 sm:px-7" onSubmit={saveStem}>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Flower name"><input className="admin-input" maxLength={120} required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field><Field label="Variety"><input className="admin-input" maxLength={120} required value={draft.variety} onChange={(event) => setDraft({ ...draft, variety: event.target.value })} /></Field></div>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Flower group"><select className="admin-input" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as CustomBouquetStemInput['category'] })}><option value="rose">{t('Rose')}</option><option value="carnation">{t('Carnation')}</option><option value="chrysanthemum">{t('Chrysanthemum')}</option><option value="other">{t('Other')}</option></select></Field><Field label="Color (hex)"><div className="flex gap-2"><input className="admin-input" value={draft.color} pattern="#[0-9a-fA-F]{6}" required onChange={(event) => setDraft({ ...draft, color: event.target.value })} /><input aria-label={t('Choose flower color')} className="h-10 w-12 shrink-0 border border-[#ddd2c2] bg-transparent p-1" type="color" value={/^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : '#9db99a'} onChange={(event) => setDraft({ ...draft, color: event.target.value })} /></div></Field></div>
        <Field label="Flower images">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {draft.imageUrls.map((url, index) => <div key={`${url}-${index}`} className="relative aspect-square overflow-hidden border border-[#e5dacb] bg-[#e7dbc8]">
                <img src={url} alt={t('Flower image {name}', { name: `${draft.name || draft.variety} · ${index + 1}` })} className="h-full w-full object-cover" />
                <span className="absolute bottom-1 left-1 bg-[#f5ecde]/90 px-1.5 py-0.5 text-[9px]">{index + 1}</span>
                <button type="button" className="admin-button absolute right-1 top-1 !min-h-7 !px-2" aria-label={t('Remove flower image')} onClick={() => setDraft((current) => ({ ...current, imageUrls: current.imageUrls.filter((_, imageIndex) => imageIndex !== index) }))}><X size={13} /></button>
              </div>)}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {draft.imageUrls.length < 10 && <label className="admin-button cursor-pointer"><input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busyUpload} onChange={(event) => { void uploadStemImages(event.currentTarget.files); event.currentTarget.value = ''; }} /><ImagePlus size={14} />{t('Add flower photos')}</label>}
              <span className="text-[10px] text-[#887767]">{t('{count} of 10 photos', { count: draft.imageUrls.length })}</span>
            </div>
            {busyUpload && <p className="flex items-center gap-2 text-[10px] text-[#887767]" role="status"><LoaderCircle size={13} className="animate-spin" />{t('Uploading…')}</p>}
            <p className="text-[10px] leading-5 text-[#887767]">{t('The first photo is shown first in the store. You can add up to 10 photos for each flower.')}</p>
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Price per stem (DZD)"><input className="admin-input" type="number" min="0" max="100000000" step="1" required value={draft.unitPriceDzd} onChange={(event) => setDraft({ ...draft, unitPriceDzd: event.target.value })} /></Field><Field label="On-hand stock"><input className="admin-input" type="number" min={editing?.reservedStock ?? 0} step="1" required value={draft.stockOnHand} onChange={(event) => setDraft({ ...draft, stockOnHand: event.target.value })} /></Field></div>
        {formError && <p className="text-xs text-[#a94e36]" role="alert">{t(formError)}</p>}
        <div className="flex justify-end gap-2 border-t border-[#e5dacb] pt-4"><button type="button" className="admin-button" onClick={() => setFormOpen(false)}>{t('Cancel')}</button><button type="submit" className="admin-button admin-button-primary" disabled={busyUpload || create.isPending || update.isPending}>{(busyUpload || create.isPending || update.isPending) && <LoaderCircle size={14} className="animate-spin" />}{t('Save flower')}</button></div>
      </form>
    </Overlay>}
  </section>;
}

function SettingsPage() {
  const { t } = useLocale();
  const client = useQueryClient();
  const query = useGetStoreSettings();
  const update = useUpdateStoreSettings();
  const [draft, setDraft] = useState<StoreSettingsInput | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!query.data || draft) return;
    const { storeName, contactEmail, contactPhone, deliveryFeeDzd, lowStockThreshold, featuredProductIds, heroFlowerBagVideoUrl, heroFloralEditVideoUrl } = query.data;
    setDraft({
      storeName, contactEmail, contactPhone, deliveryFeeDzd, lowStockThreshold,
      featuredProductIds: [...(featuredProductIds ?? [])], heroFlowerBagVideoUrl, heroFloralEditVideoUrl,
    });
  }, [query.data, draft]);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!draft) return; setSaved(false); setError('');
    update.mutate({ data: { ...draft, deliveryFeeDzd: Number(draft.deliveryFeeDzd), lowStockThreshold: Number(draft.lowStockThreshold) } }, { onSuccess: (settings: StoreSettings) => { setDraft({ storeName: settings.storeName, contactEmail: settings.contactEmail, contactPhone: settings.contactPhone, deliveryFeeDzd: settings.deliveryFeeDzd, lowStockThreshold: settings.lowStockThreshold, featuredProductIds: [...(settings.featuredProductIds ?? [])], heroFlowerBagVideoUrl: settings.heroFlowerBagVideoUrl, heroFloralEditVideoUrl: settings.heroFloralEditVideoUrl }); setSaved(true); void Promise.all([client.invalidateQueries({ queryKey: getGetStoreSettingsQueryKey() }), client.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() })]); }, onError: (e) => setError(t(e.message)) });
  }
  if (query.isLoading || (!draft && query.data)) return <><PageHeading eyebrow="Shop identity / operations" title="Store settings" text="The information customers see at checkout." /><div className="admin-panel"><LoadingRows rows={4} /></div></>;
  if (query.isError || !draft) return <><PageHeading eyebrow="Shop identity / operations" title="Store settings" text="The information customers see at checkout." /><ErrorState error={query.error} retry={() => void query.refetch()} /></>;
  return <div><PageHeading eyebrow="Shop identity / operations" title="Store settings" text="Contact details and a couple of practical defaults for the daily shop." />
    <form onSubmit={save} className="grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
      <section className="admin-panel p-5 sm:p-7"><p className="admin-kicker">{t('Public details')}</p><h2 className="serif mt-1 text-2xl">{t('What customers see')}</h2><div className="mt-6 space-y-5"><Field label="Store name"><input className="admin-input" required maxLength={120} value={draft.storeName} onChange={(e) => setDraft({ ...draft, storeName: e.target.value })} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Contact email"><input className="admin-input" type="email" value={draft.contactEmail} onChange={(e) => setDraft({ ...draft, contactEmail: e.target.value })} /></Field><Field label="Contact phone"><input className="admin-input" type="tel" value={draft.contactPhone} onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })} /></Field></div><div className="border-t border-[#e5dacb] pt-5"><p className="admin-kicker">{t('Language & currency')}</p><p className="mt-2 text-xs">{t('Prices are shown in {currency}. Currency is managed by the store configuration.', { currency: query.data?.currency || 'DZD' })}</p></div></div></section>
      <div className="space-y-5">
        <section className="admin-panel p-5 sm:p-7"><p className="admin-kicker">{t('Delivery & care')}</p><h2 className="serif mt-1 text-2xl">{t('Working defaults')}</h2><div className="mt-6 space-y-5"><Field label="Delivery fee (DZD)"><input className="admin-input" type="number" min="0" step="1" value={draft.deliveryFeeDzd} onChange={(e) => setDraft({ ...draft, deliveryFeeDzd: Number(e.target.value) })} /></Field><Field label="Low-stock threshold"><input className="admin-input" type="number" min="0" step="1" value={draft.lowStockThreshold} onChange={(e) => setDraft({ ...draft, lowStockThreshold: Number(e.target.value) })} /></Field><p className="text-[10px] leading-5 text-[#887767]">{t('The dashboard uses this threshold to call attention to pieces that need a restock.')}</p></div></section>
      </div>
      <section className="admin-panel p-5 sm:p-7 xl:col-span-2">
        <p className="admin-kicker">{t('Homepage presentation')}</p><h2 className="serif mt-1 text-2xl">{t('Bouquet du jour')}</h2>
        <p className="mt-2 max-w-2xl text-xs leading-5 text-[#887767]">{t('Manage ready bouquets in Products. Add a photo, description, and price, then assign the Bouquet du jour category to show them on the homepage and in the collection.')}</p>
        <Link href="/admin/products" className="admin-button admin-button-primary mt-5 inline-flex"><Flower2 size={14} /> {t('Manage ready bouquets')}</Link>
      </section>
      <section className="admin-panel p-5 sm:p-7 xl:col-span-2">
        <p className="admin-kicker">{t('Homepage presentation')}</p>
        <h2 className="serif mt-1 text-2xl">{t('Hero videos')}</h2>
        <p className="mt-2 max-w-2xl text-xs leading-5 text-[#887767]">{t('Replace either homepage video with an MP4, WebM, or MOV file up to 100 MB. Changes appear on the storefront after you save settings.')}</p>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <HeroVideoSetting
            title="Flower preparation video"
            slot="flowerBag"
            savedUrl={query.data?.heroFlowerBagVideoUrl ?? null}
            draftUrl={draft.heroFlowerBagVideoUrl}
            fallbackUrl={`${import.meta.env.BASE_URL}assets/hero-flower-bag.mp4`}
            onChange={(url) => { setSaved(false); setDraft((current) => current ? { ...current, heroFlowerBagVideoUrl: url } : current); }}
          />
          <HeroVideoSetting
            title="Seasonal arrangement video"
            slot="floralEdit"
            savedUrl={query.data?.heroFloralEditVideoUrl ?? null}
            draftUrl={draft.heroFloralEditVideoUrl}
            fallbackUrl={`${import.meta.env.BASE_URL}assets/hero-floral-edit.mp4`}
            onChange={(url) => { setSaved(false); setDraft((current) => current ? { ...current, heroFloralEditVideoUrl: url } : current); }}
          />
        </div>
      </section>
      <div className="admin-panel flex flex-col gap-4 bg-[#e9dfd0] p-5 sm:flex-row sm:items-center sm:justify-between xl:col-span-2">
        <div><p className="admin-kicker">{t('Your changes')}</p><p className="mt-2 text-xs leading-5 text-[#766655]">{t('Updates are shared with the public storefront as soon as they are saved.')}</p>{error && <p className="mt-2 text-[10px] text-[#a94e36]" role="alert">{t(error)}</p>}</div>
        <button type="submit" className="admin-button admin-button-primary w-full sm:w-auto" disabled={update.isPending}>{update.isPending && <LoaderCircle size={14} className="animate-spin" />}{saved ? <Check size={14} /> : null}{t(saved ? 'Saved' : 'Save store settings')}</button>
      </div>
    </form>
  </div>;
}

function HeroVideoSetting({
  title, slot, savedUrl, draftUrl, fallbackUrl, onChange,
}: {
  title: string;
  slot: HeroVideoUploadInput['slot'];
  savedUrl: string | null;
  draftUrl: string | null;
  fallbackUrl: string;
  onChange: (url: string | null) => void;
}) {
  const { t } = useLocale();
  const uploadRequest = useRequestHeroVideoUpload();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedPreview, setSelectedPreview] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const uploadBusy = uploadRequest.isPending || progress !== null;
  const stagedChange = draftUrl !== savedUrl;

  useEffect(() => () => {
    if (selectedPreview) URL.revokeObjectURL(selectedPreview);
  }, [selectedPreview]);

  function selectFile(file?: File) {
    setError('');
    setProgress(null);
    if (!file) return;
    const supportedTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
    if (!supportedTypes.includes(file.type)) {
      setSelectedFile(null);
      setSelectedPreview('');
      setError(t('Choose an MP4, WebM, or MOV video.'));
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setSelectedFile(null);
      setSelectedPreview('');
      setError(t('Videos must be 100 MB or smaller.'));
      return;
    }
    setSelectedFile(file);
    setSelectedPreview(URL.createObjectURL(file));
  }

  async function uploadSelected() {
    if (!selectedFile) return;
    setError('');
    setProgress(0);
    try {
      const input: HeroVideoUploadInput = {
        name: selectedFile.name,
        size: selectedFile.size,
        contentType: selectedFile.type as HeroVideoUploadInput['contentType'],
        slot,
      };
      const signed = await uploadRequest.mutateAsync({ data: input }) as HeroVideoUpload;
      const uploadedUrl = await uploadHeroVideoToCloudinary(signed, selectedFile, setProgress);
      onChange(uploadedUrl);
      setSelectedFile(null);
      setSelectedPreview('');
      setProgress(null);
    } catch (uploadError) {
      setProgress(null);
      setError(t(uploadError instanceof Error ? uploadError.message : 'Video upload failed.'));
    }
  }

  const currentPreview = savedUrl || fallbackUrl;
  const candidatePreview = selectedPreview || draftUrl || fallbackUrl;
  return <section className="min-w-0 border border-[#e2d7c8] bg-[#fbf8f2] p-4 sm:p-5">
    <h3 className="serif text-xl">{t(title)}</h3>
    <p className="admin-kicker mt-4">{t('Currently on the homepage')}</p>
    <video key={currentPreview} className="mt-2 aspect-video w-full bg-[#34271f] object-cover" src={currentPreview} autoPlay loop muted playsInline preload="metadata" controls aria-label={t(title)} />
    {(stagedChange || selectedFile) && <>
      <p className="admin-kicker mt-4">{t(selectedFile ? 'Selected video preview' : 'Pending homepage change')}</p>
      <video key={candidatePreview} className="mt-2 aspect-video w-full bg-[#34271f] object-cover" src={candidatePreview} autoPlay loop muted playsInline preload="metadata" controls aria-label={t(title)} />
    </>}
    <label className="admin-button mt-4 flex w-full cursor-pointer justify-center">
      <input className="sr-only" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" disabled={uploadBusy} onChange={(event) => { selectFile(event.target.files?.[0]); event.currentTarget.value = ''; }} />
      <Video size={14} /> {t('Choose video')}
    </label>
    {selectedFile && <button type="button" className="admin-button admin-button-primary mt-2 w-full justify-center" onClick={() => void uploadSelected()} disabled={uploadBusy}>
      {uploadBusy ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowUpRight size={14} />}
      {t(uploadBusy ? 'Uploading video' : 'Upload replacement')}
    </button>}
    {selectedFile && !uploadBusy && <button type="button" className="admin-button mt-2 w-full justify-center" onClick={() => { setSelectedFile(null); setSelectedPreview(''); setError(''); }}>
      <X size={14} /> {t('Discard selected video')}
    </button>}
    {progress !== null && <div className="mt-3" role="status">
      <div className="mb-1 flex justify-between text-[10px] text-[#776858]"><span>{t('Upload progress')}</span><span>{progress}%</span></div>
      <progress className="h-2 w-full accent-[#a94e36]" max={100} value={progress} />
    </div>}
    {(savedUrl || draftUrl) && <button type="button" className="admin-button mt-2 w-full justify-center text-[#a94e36]" disabled={uploadBusy} onClick={() => { setSelectedFile(null); setSelectedPreview(''); setError(''); onChange(null); }}>
      <X size={14} /> {t('Remove replacement')}
    </button>}
    {stagedChange && <p className="mt-3 text-[10px] leading-5 text-[#806955]" role="status">{t('This change is not live until you save store settings.')}</p>}
    {error && <p className="mt-3 text-[10px] leading-5 text-[#a94e36]" role="alert">{error}</p>}
  </section>;
}

function uploadHeroVideoToCloudinary(
  signed: HeroVideoUpload,
  file: File,
  onProgress: (percent: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    for (const [key, value] of Object.entries(signed.uploadParameters)) form.append(key, String(value));
    const request = new XMLHttpRequest();
    request.open('POST', signed.uploadURL);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    request.onerror = () => reject(new Error('Video upload failed. Check your connection and try again.'));
    request.onabort = () => reject(new Error('Video upload was cancelled.'));
    request.onload = () => {
      let payload: { secure_url?: unknown; error?: { message?: string } };
      try {
        payload = JSON.parse(request.responseText) as typeof payload;
      } catch {
        reject(new Error('Cloudinary returned an unreadable upload response.'));
        return;
      }
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(payload.error?.message || `Video upload failed (${request.status}).`));
        return;
      }
      if (typeof payload.secure_url !== 'string'
        || !/^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(payload.secure_url)) {
        reject(new Error('Cloudinary did not return a valid video URL.'));
        return;
      }
      onProgress(100);
      resolve(payload.secure_url);
    };
    request.send(form);
  });
}
