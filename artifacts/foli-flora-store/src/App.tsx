import { useEffect, useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ArrowRight, Check, Menu, Minus, Plus, Search, ShoppingBag, Sparkles, Trash2, X } from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, Router as WouterRouter, useLocation } from 'wouter';

type Category = 'BOXES' | 'BOUQUET DE CHOCOLAT' | 'BOUQUET DE FLEURS' | 'BOX LOCATION';
type Product = { id: string; name: string; category: Category; price: number; note: string; image: string; size: string; badge?: string };
type CartLine = Product & { quantity: number };

const assetPath = (asset: string) => `${import.meta.env.BASE_URL}${asset.replace(/^\/+/, '')}`;
const flowerBagImages = ['flower-bag-01.jpg', 'flower-bag-02.jpg', 'flower-bag-03.jpg', 'flower-bag-04.jpg'].map((asset) => assetPath(`/assets/${asset}`));
const flowerBagMin = 6;
const flowerBagMax = 30;
const flowerBagDefault = 12;
const daPerUsd = 135;
const flowerBagPrice = (stems: number) => Math.round((42 + stems * 8) * daPerUsd);
const roseFlowesImages = ['rose-flowes-01.jpg', 'rose-flowes-02.jpg', 'rose-flowes-03.jpg', 'rose-flowes-04.jpg', 'rose-flowes-05.jpg'].map((asset) => assetPath(`/assets/${asset}`));
const roseFlowesMin = 6;
const roseFlowesMax = 30;
const roseFlowesDefault = 12;
const roseFlowesPrice = (stems: number) => Math.round((500 / roseFlowesDefault) * stems);
const products: Product[] = [
  { id: 'flower-bag', name: 'flower bag', category: 'BOUQUET DE FLEURS', price: flowerBagPrice(flowerBagDefault), note: 'A black keepsake bag, composed with roses and airy white blooms to your count.', image: flowerBagImages[0], size: 'From 6 stems', badge: 'Made to order' },
  { id: 'rose-flowes', name: 'ROSE FLOWES', category: 'BOUQUET DE FLEURS', price: roseFlowesPrice(roseFlowesDefault), note: 'Soft pink and ivory roses wrapped in a light, airy finish.', image: roseFlowesImages[0], size: 'From 6 stems', badge: 'New' },
];
const categories = [...new Set(products.map((product) => product.category))];

const money = (value: number) => `${Math.round(value).toLocaleString('fr-DZ')} DA`;

function restoreCart(saved: string | null): CartLine[] {
  if (!saved) return [];

  try {
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];

    const restored = new Map<string, CartLine>();
    for (const value of parsed) {
      if (!value || typeof value !== 'object') continue;
      const candidate = value as { id?: unknown; quantity?: unknown };
      if (typeof candidate.id !== 'string' || !Number.isInteger(candidate.quantity) || (candidate.quantity as number) < 1) continue;

      const flowerBagMatch = /^flower-bag-(\d+)$/.exec(candidate.id);
      const roseFlowesMatch = /^rose-flowes-(\d+)$/.exec(candidate.id);
      const stems = Number(flowerBagMatch?.[1] ?? roseFlowesMatch?.[1]);
      const baseProduct = products.find((product) => product.id === (flowerBagMatch ? 'flower-bag' : 'rose-flowes'));
      if (!baseProduct) continue;

      if ((flowerBagMatch || roseFlowesMatch) && (!Number.isInteger(stems) || stems < 6 || stems > 30)) continue;
      if (!flowerBagMatch && !roseFlowesMatch && candidate.id !== 'rose-flowes') continue;

      const quantity = candidate.quantity as number;
      const customLine: CartLine = flowerBagMatch
        ? { ...baseProduct, id: candidate.id, price: flowerBagPrice(stems), size: `${stems} stems · custom`, note: `${stems} flowers composed in the signature black bag.`, quantity }
        : roseFlowesMatch
          ? { ...baseProduct, id: candidate.id, price: roseFlowesPrice(stems), size: `${stems} stems · custom`, note: `${stems} roses composed in the pastel ROSE FLOWES bouquet.`, quantity }
          : { ...baseProduct, id: 'rose-flowes', quantity };

      const existing = restored.get(customLine.id);
      restored.set(customLine.id, existing ? { ...existing, quantity: existing.quantity + customLine.quantity } : customLine);
    }
    return [...restored.values()];
  } catch {
    return [];
  }
}

function AppSplash({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 2600);
    return () => window.clearTimeout(timer);
  }, [onDone]);
  return (
    <div className="splash-exit fixed inset-0 z-50 flex items-center justify-center bg-[#241811] text-[#f3e7d4]" aria-label="Foli FLORA loading">
      <div className="relative text-center">
        <div className="splash-copy">
          <p className="mono mb-5 text-[10px] uppercase tracking-[.35em] text-[#d9a348]">A little ceremony</p>
          <span className="wordmark-crop wordmark-crop-splash mx-auto block w-[min(78vw,360px)]" role="img" aria-label="Foli FLORA" />
          <div className="draw-line mx-auto mt-7 h-px w-44 bg-[#d9a348]" />
        </div>
      </div>
    </div>
  );
}

function Header({ cartCount, onCart, onMenu, onSearch, detailPage = false }: { cartCount: number; onCart: () => void; onMenu: () => void; onSearch: () => void; detailPage?: boolean }) {
  const homeHref = import.meta.env.BASE_URL;
  const anchor = (id: string) => detailPage ? `${homeHref}#${id}` : `#${id}`;
  return (
    <header className="sticky top-0 z-30 border-b border-[#c9b99e]/70 bg-[#f0e8d9]/95 backdrop-blur-md">
      <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
        <button type="button" onClick={onMenu} className="rounded-sm p-2 lg:hidden" aria-label="Open menu" data-testid="button-open-menu"><Menu size={21} strokeWidth={1.5} /></button>
        <a href={detailPage ? homeHref : '#top'} className="group flex items-center gap-2" data-testid="link-brand">
          <span className="wordmark-crop wordmark-crop-header block h-10 w-[146px] sm:h-11 sm:w-[170px]" role="img" aria-label="Foli FLORA" />
          <span className="mono hidden text-[8px] uppercase tracking-[.25em] text-[#806955] sm:block">atelier gifts</span>
        </a>
        <nav className="hidden items-center gap-8 lg:flex" aria-label="Primary navigation">
           <a href={anchor('collections')} className="mono text-[10px] tracking-[.2em] text-[#594738] transition-colors hover:text-[#af4d28]" data-testid="link-collections">COLLECTIONS</a>
           <a href={anchor('story')} className="mono text-[10px] tracking-[.2em] text-[#594738] transition-colors hover:text-[#af4d28]" data-testid="link-story">OUR STORY</a>
           <a href={anchor('journal')} className="mono text-[10px] tracking-[.2em] text-[#594738] transition-colors hover:text-[#af4d28]" data-testid="link-journal">THE JOURNAL</a>
        </nav>
        <div className="flex items-center gap-3">
          <button type="button" onClick={onSearch} aria-label="Search collections" className="hidden rounded-sm p-2 transition-colors hover:bg-[#e4d9c7] sm:block" data-testid="button-search"><Search size={19} strokeWidth={1.4} /></button>
          <button type="button" onClick={onCart} className="relative flex items-center gap-2 rounded-sm px-2 py-2 text-[#3a271b] transition-colors hover:bg-[#e4d9c7]" data-testid="button-open-cart">
            <ShoppingBag size={19} strokeWidth={1.4} /><span className="mono text-[10px] tracking-[.15em]">BAG</span>
            {cartCount > 0 && <span className="absolute -right-1 -top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#af4d28] px-1 text-[9px] text-[#f9f0e3]" data-testid="text-cart-count">{cartCount}</span>}
          </button>
        </div>
      </div>
    </header>
  );
}

function Hero({ onBrowse }: { onBrowse: () => void }) {
  return (
    <section id="top" className="relative overflow-hidden bg-[#241811] text-[#f4e7d4]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_78%_42%,rgba(180,98,48,.3),transparent_30%),linear-gradient(110deg,transparent_50%,rgba(217,163,72,.06)_50%,transparent_72%)]" />
       <img src={assetPath('/assets/hero-red-rose.png')} alt="" aria-hidden="true" className="pointer-events-none absolute right-[-28px] top-[8%] z-[1] block w-[150px] opacity-80 mix-blend-screen sm:right-[28%] sm:w-[240px] lg:right-[32%] lg:top-[9%] lg:w-[300px]" />
      <div className="pointer-events-none absolute bottom-0 left-[8%] top-0 hidden w-px bg-[#8e633f]/30 lg:block" />
      <div className="relative mx-auto grid min-h-[690px] max-w-[1440px] items-center gap-10 px-6 py-20 sm:px-10 lg:grid-cols-[1.05fr_.95fr] lg:px-20 lg:py-24">
        <p className="mono absolute bottom-10 left-6 hidden -rotate-90 origin-left text-[9px] uppercase tracking-[.3em] text-[#9b7554] lg:block">The house of considered gifts</p>
        <div className="relative z-10 max-w-2xl">
          <div className="mb-7 flex items-center gap-3"><span className="h-px w-9 bg-[#d9a348]" /><p className="mono text-[10px] uppercase tracking-[.34em] text-[#dfad57]">Real flowers, thoughtfully arranged</p></div>
          <h1 className="serif max-w-[720px] text-[clamp(4.2rem,9vw,8.2rem)] leading-[.79] tracking-[-.055em]">Give a little<br /><span className="relative italic text-[#da9a43]">wonder.<span className="absolute -right-6 -top-2 hidden text-3xl not-italic text-[#d9a348] lg:block">↗</span></span></h1>
          <p className="mt-10 max-w-[380px] text-[15px] leading-7 text-[#d5c4af]">Flowers, chocolate, and objects for the moment that deserves more than a delivery notification.</p>
          <div className="mt-10 flex flex-wrap items-center gap-6"><button type="button" onClick={onBrowse} className="group inline-flex items-center gap-4 border-b border-[#d9a348] pb-2 text-[12px] uppercase tracking-[.19em] text-[#f4e7d4] transition-colors hover:text-[#dfad57]" data-testid="button-browse-collection">Explore the collection <ArrowRight size={17} strokeWidth={1.3} className="transition-transform group-hover:translate-x-1" /></button><span className="mono text-[9px] uppercase tracking-[.14em] text-[#9b7554]">Est. 2019 / Brooklyn</span></div>
        </div>
        <div className="relative mx-auto h-[430px] w-full max-w-[460px] lg:h-[560px]">
          <div className="absolute right-[8%] top-[4%] h-[72%] w-[76%] rotate-[5deg] overflow-hidden rounded-[48%_52%_45%_55%/35%_40%_60%_65%] border border-[#e1ad5a]/40 shadow-[16px_22px_70px_rgba(0,0,0,.32)]">
             <video autoPlay loop muted playsInline preload="metadata" poster={assetPath('/assets/box-saffron.jpg')} aria-label="Flower bag atelier film" className="h-full w-full object-cover">
               <source src={assetPath('/assets/hero-flower-bag.mp4')} type="video/mp4" />
            </video>
          </div>
          <div className="absolute bottom-[4%] left-[4%] h-[54%] w-[46%] -rotate-[10deg] overflow-hidden rounded-[42%_58%_50%_50%/55%_42%_58%_45%] border-8 border-[#2b1c15] shadow-2xl">
             <video autoPlay loop muted playsInline preload="metadata" poster={assetPath('/assets/bouquet-terracotta.jpg')} aria-label="Foli FLORA floral arrangement film" className="h-full w-full object-cover">
               <source src={assetPath('/assets/hero-floral-edit.mp4')} type="video/mp4" />
            </video>
          </div>
          <div className="absolute bottom-[18%] right-[0] flex h-28 w-28 -rotate-12 items-center justify-center rounded-full border border-[#d9a348]/50 bg-[#2b1c15]/75 text-center backdrop-blur-sm">
            <span className="serif text-lg italic leading-5 text-[#e4b65c]">made<br />to keep</span>
          </div>
          <div className="mono absolute right-[2%] top-[25%] hidden text-[9px] uppercase tracking-[.18em] text-[#c09b6c] lg:block [writing-mode:vertical-rl]">01 / 04 &nbsp; keepsakes</div>
        </div>
      </div>
      <div className="relative flex overflow-hidden border-t border-[#8e633f]/40 py-3 text-[#d2aa73]">
        <div className="marquee flex min-w-max items-center gap-10 whitespace-nowrap">
          {Array.from({ length: 2 }).map((_, index) => <span key={index} className="mono text-[9px] uppercase tracking-[.28em]">FOLI FLORA <i className="px-3 text-[#af4d28]">·</i> THE ART OF GIVING <i className="px-3 text-[#af4d28]">·</i> FLOWERS WITH A MEMORY</span>)}
        </div>
      </div>
    </section>
  );
}

function CollectionRail({ active, onSelect }: { active: Category | 'ALL'; onSelect: (category: Category | 'ALL') => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-2" role="tablist" aria-label="Product collections">
      <button type="button" role="tab" aria-selected={active === 'ALL'} onClick={() => onSelect('ALL')} className={`shrink-0 border px-4 py-2 text-[10px] uppercase tracking-[.14em] transition-colors ${active === 'ALL' ? 'border-[#3a271b] bg-[#3a271b] text-[#f6ecdd]' : 'border-[#c9b99e] text-[#685646] hover:border-[#af4d28]'}`} data-testid="button-filter-all">All pieces</button>
      {categories.map((category) => <button type="button" role="tab" aria-selected={active === category} onClick={() => onSelect(category)} key={category} className={`shrink-0 border px-4 py-2 text-[10px] uppercase tracking-[.14em] transition-colors ${active === category ? 'border-[#3a271b] bg-[#3a271b] text-[#f6ecdd]' : 'border-[#c9b99e] text-[#685646] hover:border-[#af4d28]'}`} data-testid={`button-filter-${category.toLowerCase().replaceAll(' ', '-')}`}>{category}</button>)}
    </div>
  );
}

function ProductCard({ product, onAdd, onOpenProduct }: { product: Product; onAdd: (product: Product) => void; onOpenProduct: (product: Product) => void }) {
  const isFlowerBag = product.id === 'flower-bag';
  return (
    <article className="product-card group relative" data-testid={`card-product-${product.id}`}>
      <div className="relative aspect-[.88] overflow-hidden bg-[#dcccb5]">
        <button type="button" onClick={() => onOpenProduct(product)} className="absolute inset-0 h-full w-full text-left" aria-label={isFlowerBag ? 'Discover flower bag' : `Add ${product.name} to bag`}>
          <img src={product.image} alt={product.name} className="product-image h-full w-full object-cover" />
        </button>
        <div className="absolute inset-x-0 bottom-0 flex translate-y-full items-center justify-center bg-[#2b1c15]/92 py-4 text-[#f8efdf] transition-transform duration-300 group-hover:translate-y-0 max-sm:translate-y-0">
          <button type="button" onClick={() => isFlowerBag ? onOpenProduct(product) : onAdd(product)} className="flex items-center gap-2 text-[10px] uppercase tracking-[.2em]" data-testid={isFlowerBag ? `button-view-${product.id}` : `button-add-${product.id}`}><Plus size={15} /> {isFlowerBag ? 'Discover the flower bag' : 'Add to bag'}</button>
        </div>
        <span className="mono absolute right-3 top-3 text-[9px] tracking-[.15em] text-[#f7ebd9] mix-blend-difference">F / {String(products.findIndex((item) => item.id === product.id) + 1).padStart(2, '0')}</span>
        {product.badge && <span className="mono absolute left-3 top-3 bg-[#e6b355] px-2 py-1 text-[9px] uppercase tracking-[.13em] text-[#352116]">{product.badge}</span>}
      </div>
      <div className="flex items-start justify-between gap-3 pt-4">
        <button type="button" onClick={() => onOpenProduct(product)} className="text-left"><h3 className="serif text-[23px] leading-none" data-testid={`text-product-name-${product.id}`}>{product.name}</h3><p className="mt-2 text-[11px] leading-5 text-[#806d5b]">{product.note}</p></button>
        <p className="mono whitespace-nowrap pt-1 text-[11px]" data-testid={`text-price-${product.id}`}>{money(product.price)}</p>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3"><p className="mono text-[9px] uppercase tracking-[.14em] text-[#af4d28]">{product.category} / {product.size}</p><button type="button" onClick={() => isFlowerBag ? onOpenProduct(product) : onAdd(product)} className="flex h-7 w-7 items-center justify-center rounded-full border border-[#c9b99e] text-[#af4d28] transition-colors hover:border-[#af4d28] hover:bg-[#af4d28] hover:text-[#f7ebd9] sm:hidden" aria-label={isFlowerBag ? 'Discover flower bag' : `Add ${product.name} to bag`} data-testid={isFlowerBag ? `button-mobile-view-${product.id}` : `button-mobile-add-${product.id}`}><Plus size={14} /></button></div>
    </article>
  );
}

function ProductSection({ onAdd, onOpenProduct }: { onAdd: (product: Product) => void; onOpenProduct: (product: Product) => void }) {
  const [active, setActive] = useState<Category | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => products.filter((product) => (active === 'ALL' || product.category === active) && `${product.name} ${product.note}`.toLowerCase().includes(query.toLowerCase())), [active, query]);
  return (
    <section id="collections" className="mx-auto max-w-[1440px] px-6 py-24 sm:px-10 lg:px-20">
      <div className="mb-12 flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
        <div><p className="mono mb-4 text-[10px] uppercase tracking-[.3em] text-[#af4d28]">01 / The collection</p><h2 className="serif text-5xl leading-none sm:text-6xl">A present with<br /><span className="italic text-[#af4d28]">a point of view.</span></h2><p className="mt-7 max-w-sm text-[12px] leading-6 text-[#806d5b]">For birthdays, thresholds, and the ordinary Tuesday that deserves a little ceremony.</p></div>
        <div className="flex w-full flex-col gap-4 lg:w-auto lg:items-end"><label className="relative block w-full lg:w-64"><span className="sr-only">Search pieces</span><Search className="absolute left-0 top-2 text-[#9a846e]" size={16} strokeWidth={1.4} /><input id="input-search-products" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search the edit" className="w-full border-b border-[#c9b99e] bg-transparent py-2 pl-7 text-[12px] placeholder:text-[#9a846e] focus:border-[#af4d28] focus:outline-none" data-testid="input-search-products" /></label><CollectionRail active={active} onSelect={setActive} /></div>
      </div>
      <div className="mb-12 grid border-y border-[#c9b99e] py-4 text-[10px] uppercase tracking-[.18em] text-[#806d5b] sm:grid-cols-4">
        <span className="border-b border-[#c9b99e] py-2 sm:border-b-0 sm:border-r sm:pl-3">01 / composed by hand</span>
        <span className="border-b border-[#c9b99e] py-2 sm:border-b-0 sm:border-r sm:pl-5">02 / seasonal stems</span>
        <span className="border-b border-[#c9b99e] py-2 sm:border-b-0 sm:border-r sm:pl-5">03 / wrapped in-house</span>
        <span className="py-2 sm:pl-5">04 / delivered with care</span>
      </div>
      {filtered.length > 0 ? <div className="grid gap-x-5 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">{filtered.map((product) => <ProductCard key={product.id} product={product} onAdd={onAdd} onOpenProduct={onOpenProduct} />)}</div> : <div className="border border-dashed border-[#c9b99e] py-20 text-center"><p className="serif text-3xl italic">Nothing in this edit, yet.</p><button type="button" className="mt-4 text-[11px] uppercase tracking-[.18em] text-[#af4d28]" onClick={() => { setActive('ALL'); setQuery(''); }} data-testid="button-reset-search">Reset the search</button></div>}
    </section>
  );
}

function FlowerBagDetail({ onBack, onAdd }: { onBack: () => void; onAdd: (stems: number) => void }) {
  const [stems, setStems] = useState(flowerBagDefault);
  const price = flowerBagPrice(stems);
  const updateStems = (value: number) => setStems(Math.min(flowerBagMax, Math.max(flowerBagMin, value)));

  return (
    <section className="mx-auto max-w-[1440px] px-6 py-10 sm:px-10 sm:py-16 lg:px-20 lg:py-20">
      <button type="button" onClick={onBack} className="group mb-10 flex items-center gap-3 text-[10px] uppercase tracking-[.18em] text-[#806955] transition-colors hover:text-[#af4d28]" data-testid="button-back-to-collection">
        <ArrowRight size={15} className="rotate-180 transition-transform group-hover:-translate-x-1" /> Back to the collection
      </button>
      <div className="grid gap-12 lg:grid-cols-[1.12fr_.88fr] lg:items-start lg:gap-20">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <figure className="group relative col-span-2 aspect-[1.08] overflow-hidden bg-[#d4c1a7]">
            <img src={flowerBagImages[0]} alt="Flower bag with red and cream roses" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
            <span className="mono absolute bottom-4 left-4 bg-[#f5ecde]/90 px-3 py-2 text-[9px] uppercase tracking-[.16em] text-[#3a271b]">The flower bag / 01</span>
          </figure>
          {flowerBagImages.slice(1).map((image, index) => (
            <figure key={image} className="group aspect-[.84] overflow-hidden bg-[#d4c1a7]">
              <img src={image} alt={`Flower bag detail view ${index + 2}`} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
            </figure>
          ))}
        </div>
        <div className="lg:sticky lg:top-28">
          <p className="mono text-[10px] uppercase tracking-[.28em] text-[#af4d28]">04 / Bouquet de fleurs</p>
          <h1 className="serif mt-5 text-[clamp(4rem,8vw,7.2rem)] leading-[.78] tracking-[-.05em]">flower<br /><span className="italic text-[#af4d28]">bag.</span></h1>
          <p className="mt-9 max-w-md text-[14px] leading-7 text-[#806955]">A sculptural black keepsake bag filled with roses, delicate white blooms, and a ribbon made for the moment of giving.</p>
          <div className="mt-10 border-y border-[#c9b99e] py-6">
            <div className="flex items-center justify-between gap-4">
              <p className="mono text-[10px] uppercase tracking-[.18em] text-[#594738]">How many flowers?</p>
              <p className="serif text-2xl text-[#af4d28]" aria-live="polite">{stems} stems</p>
            </div>
            <div className="mt-6 flex items-center gap-3">
              <button type="button" onClick={() => updateStems(stems - 1)} className="flex h-10 w-10 items-center justify-center border border-[#c9b99e] text-[#af4d28] transition-colors hover:border-[#af4d28] hover:bg-[#af4d28] hover:text-[#fff2e3]" aria-label="Remove one flower" data-testid="button-decrease-stems"><Minus size={15} /></button>
              <input type="range" min={flowerBagMin} max={flowerBagMax} value={stems} onChange={(event) => updateStems(Number(event.target.value))} className="flower-range h-1 min-w-0 flex-1 cursor-pointer accent-[#af4d28]" aria-label="Number of flowers" data-testid="input-flower-count" />
              <button type="button" onClick={() => updateStems(stems + 1)} className="flex h-10 w-10 items-center justify-center border border-[#c9b99e] text-[#af4d28] transition-colors hover:border-[#af4d28] hover:bg-[#af4d28] hover:text-[#fff2e3]" aria-label="Add one flower" data-testid="button-increase-stems"><Plus size={15} /></button>
            </div>
            <div className="mt-3 flex justify-between text-[9px] uppercase tracking-[.14em] text-[#9a846e]"><span>{flowerBagMin} stems</span><span>{flowerBagMax} stems</span></div>
            <div className="mt-6 flex flex-wrap gap-2">
              {[6, 9, 12, 15, 18, 24].map((option) => <button type="button" key={option} onClick={() => setStems(option)} className={`border px-3 py-2 text-[10px] uppercase tracking-[.12em] transition-colors ${stems === option ? 'border-[#3a271b] bg-[#3a271b] text-[#f6ecdd]' : 'border-[#c9b99e] text-[#685646] hover:border-[#af4d28]'}`} aria-pressed={stems === option} data-testid={`button-stems-${option}`}>{option}</button>)}
            </div>
            <p className="mt-5 text-[11px] leading-5 text-[#806955]">Every additional stem is added by hand to the composition. Choose a smaller gesture or make it gloriously abundant.</p>
          </div>
          <div className="mt-7 flex items-end justify-between gap-5">
            <div><p className="mono text-[9px] uppercase tracking-[.18em] text-[#9a846e]">Your composition</p><p className="serif mt-1 text-4xl" aria-live="polite" data-testid="text-flower-bag-price">{money(price)}</p></div>
            <p className="mono pb-1 text-[9px] uppercase tracking-[.14em] text-[#af4d28]">Made to order</p>
          </div>
          <button type="button" onClick={() => onAdd(stems)} className="mt-7 flex w-full items-center justify-center gap-3 bg-[#af4d28] py-4 text-[11px] uppercase tracking-[.2em] text-[#fff2e3] transition-colors hover:bg-[#873b23]" data-testid="button-add-flower-bag">Add flower bag to bag <ArrowRight size={16} /></button>
          <p className="mt-4 text-center text-[10px] text-[#9a846e]">A handwritten note can be added at checkout.</p>
        </div>
      </div>
    </section>
  );
}

function RoseFlowesDetail({ onBack, onAdd }: { onBack: () => void; onAdd: (stems: number) => void }) {
  const [stems, setStems] = useState(roseFlowesDefault);
  const price = roseFlowesPrice(stems);
  const updateStems = (value: number) => setStems(Math.min(roseFlowesMax, Math.max(roseFlowesMin, value)));

  return (
    <section className="mx-auto max-w-[1440px] px-6 py-10 sm:px-10 sm:py-16 lg:px-20 lg:py-20">
      <button type="button" onClick={onBack} className="group mb-10 flex items-center gap-3 text-[10px] uppercase tracking-[.18em] text-[#806955] transition-colors hover:text-[#af4d28]" data-testid="button-back-to-collection">
        <ArrowRight size={15} className="rotate-180 transition-transform group-hover:-translate-x-1" /> Back to the collection
      </button>
      <div className="grid gap-12 lg:grid-cols-[1.12fr_.88fr] lg:items-start lg:gap-20">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <figure className="group relative col-span-2 aspect-[1.08] overflow-hidden bg-[#e3d9cf]">
            <img src={roseFlowesImages[0]} alt="ROSE FLOWES pastel pink and ivory rose bouquet" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
            <span className="mono absolute bottom-4 left-4 bg-[#f5ecde]/90 px-3 py-2 text-[9px] uppercase tracking-[.16em] text-[#3a271b]">Rose flowes / 01</span>
          </figure>
          {roseFlowesImages.slice(1).map((image, index) => (
            <figure key={image} className="group aspect-[.84] overflow-hidden bg-[#e3d9cf]">
              <img src={image} alt={`ROSE FLOWES bouquet detail view ${index + 2}`} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
            </figure>
          ))}
        </div>
        <div className="lg:sticky lg:top-28">
          <p className="mono text-[10px] uppercase tracking-[.28em] text-[#af4d28]">02 / Bouquet de fleurs</p>
          <h1 className="serif mt-5 text-[clamp(3.8rem,7vw,6.8rem)] leading-[.78] tracking-[-.05em]">ROSE<br /><span className="italic text-[#af4d28]">FLOWES.</span></h1>
          <p className="mt-9 max-w-md text-[14px] leading-7 text-[#806955]">A gentle pastel bouquet of pink and ivory roses, wrapped in layers of light paper and finished with a soft ribbon.</p>
          <div className="mt-10 border-y border-[#c9b99e] py-6">
            <div className="flex items-center justify-between gap-4">
              <p className="mono text-[10px] uppercase tracking-[.18em] text-[#594738]">How many roses?</p>
              <p className="serif text-2xl text-[#af4d28]" aria-live="polite">{stems} stems</p>
            </div>
            <div className="mt-6 flex items-center gap-3">
              <button type="button" onClick={() => updateStems(stems - 1)} className="flex h-10 w-10 items-center justify-center border border-[#c9b99e] text-[#af4d28] transition-colors hover:border-[#af4d28] hover:bg-[#af4d28] hover:text-[#fff2e3]" aria-label="Remove one rose" data-testid="button-decrease-rose-flowes-stems"><Minus size={15} /></button>
              <input type="range" min={roseFlowesMin} max={roseFlowesMax} value={stems} onChange={(event) => updateStems(Number(event.target.value))} className="flower-range h-1 min-w-0 flex-1 cursor-pointer accent-[#af4d28]" aria-label="Number of roses in ROSE FLOWES" data-testid="input-rose-flowes-count" />
              <button type="button" onClick={() => updateStems(stems + 1)} className="flex h-10 w-10 items-center justify-center border border-[#c9b99e] text-[#af4d28] transition-colors hover:border-[#af4d28] hover:bg-[#af4d28] hover:text-[#fff2e3]" aria-label="Add one rose" data-testid="button-increase-rose-flowes-stems"><Plus size={15} /></button>
            </div>
            <div className="mt-3 flex justify-between text-[9px] uppercase tracking-[.14em] text-[#9a846e]"><span>{roseFlowesMin} stems</span><span>{roseFlowesMax} stems</span></div>
            <div className="mt-6 flex flex-wrap gap-2">
              {[6, 9, 12, 15, 18, 24].map((option) => <button type="button" key={option} onClick={() => setStems(option)} className={`border px-3 py-2 text-[10px] uppercase tracking-[.12em] transition-colors ${stems === option ? 'border-[#3a271b] bg-[#3a271b] text-[#f6ecdd]' : 'border-[#c9b99e] text-[#685646] hover:border-[#af4d28]'}`} aria-pressed={stems === option} data-testid={`button-rose-flowes-stems-${option}`}>{option}</button>)}
            </div>
            <p className="mt-5 text-[11px] leading-5 text-[#806955]">The bouquet grows with your gesture. Choose the number of roses you would like composed into this pastel edit.</p>
          </div>
          <div className="mt-7 grid grid-cols-2 gap-5 border-b border-[#c9b99e] pb-6">
            <div><p className="serif text-2xl text-[#af4d28]">Soft palette</p><p className="mono mt-2 text-[9px] uppercase leading-4 tracking-[.12em] text-[#9a846e]">Pink & ivory<br />garden roses</p></div>
            <div><p className="serif text-2xl text-[#af4d28]">One of one</p><p className="mono mt-2 text-[9px] uppercase leading-4 tracking-[.12em] text-[#9a846e]">Wrapped<br />by hand</p></div>
          </div>
          <div className="mt-7 flex items-end justify-between gap-5">
            <div><p className="mono text-[9px] uppercase tracking-[.18em] text-[#9a846e]">Your composition</p><p className="serif mt-1 text-4xl" aria-live="polite" data-testid="text-rose-flowes-price">{money(price)}</p></div>
            <p className="mono pb-1 text-[9px] uppercase tracking-[.14em] text-[#af4d28]">Ready to send</p>
          </div>
          <button type="button" onClick={() => onAdd(stems)} className="mt-7 flex w-full items-center justify-center gap-3 bg-[#af4d28] py-4 text-[11px] uppercase tracking-[.2em] text-[#fff2e3] transition-colors hover:bg-[#873b23]" data-testid="button-add-rose-flowes">Add ROSE FLOWES to bag <ArrowRight size={16} /></button>
          <p className="mt-4 text-center text-[10px] text-[#9a846e]">A handwritten note can be added at checkout.</p>
        </div>
      </div>
    </section>
  );
}

function Story() {
  return (
    <section id="story" className="bg-[#d8c6ab] text-[#332218]">
      <div className="mx-auto grid max-w-[1440px] items-center gap-14 px-6 py-24 sm:px-10 lg:grid-cols-[.86fr_1.14fr] lg:px-20 lg:py-32">
        <div className="relative mx-auto w-full max-w-[430px]">
          <div className="aspect-[.82] overflow-hidden rounded-[48%_48%_2%_2%/38%_38%_2%_2%] bg-[#8e4b2d]"><img src={assetPath('/assets/atelier-vase.jpg')} alt="Flowers arranged in the Foli FLORA atelier" className="h-full w-full object-cover mix-blend-multiply opacity-90" /></div>
          <div className="absolute -bottom-6 -right-4 flex h-28 w-28 rotate-6 items-center justify-center rounded-full border border-[#a85230] bg-[#d8c6ab] text-center"><span className="serif text-xl italic leading-5">slow<br />flowers</span></div>
        </div>
        <div className="max-w-xl"><p className="mono mb-5 text-[10px] uppercase tracking-[.3em] text-[#af4d28]">02 / Our point of view</p><h2 className="serif text-6xl leading-[.9] sm:text-8xl">Small gestures<br /><span className="italic text-[#af4d28]">stay.</span></h2><p className="mt-8 max-w-md text-[15px] leading-7 text-[#614b3b]">Foli FLORA began at a long kitchen table, with an instinct for the things people hold onto: a ribbon, a scent, the card tucked behind a stem. Every piece is composed by hand, in the rhythm of the season.</p><div className="mt-10 grid max-w-md grid-cols-2 gap-8 border-t border-[#b39b7d] pt-5"><div><p className="serif text-3xl">01</p><p className="mono mt-2 text-[9px] uppercase leading-4 tracking-[.14em] text-[#806955]">Composed in<br />small numbers</p></div><div><p className="serif text-3xl">02</p><p className="mono mt-2 text-[9px] uppercase leading-4 tracking-[.14em] text-[#806955]">Wrapped for<br />the unwrapping</p></div></div></div>
      </div>
    </section>
  );
}

function Journal() {
  const [showNotes, setShowNotes] = useState(false);
  const [selectedNote, setSelectedNote] = useState<number | null>(null);
  const notes = [
    {
      category: 'A field note',
      title: 'Why the best gifts feel a little bit like secrets.',
      summary: 'On the quiet pleasure of choosing something that could only belong to one person.',
      body: 'The best gifts begin with noticing. A favorite color, a passing remark, the small detail someone thought no one heard. A thoughtful arrangement turns those observations into something they can hold.',
      action: 'Read the note',
    },
    {
      category: 'At the table',
      title: 'A palette for late summer.',
      summary: 'Warm terracotta, soft cream, and the last color of the season.',
      body: 'Late summer asks for a softer palette: warm terracotta beside pale petals, with a little green still holding on. We start with what is in season and let the stems decide the rest.',
      action: 'Read the edit',
    },
    {
      category: 'The ritual',
      title: 'The art of the arrival.',
      summary: 'A few details that make giving flowers feel personal.',
      body: 'A bouquet is only part of the moment. A note in your own words, careful wrapping, and the right time to arrive give the gesture room to feel like yours.',
      action: 'Read the story',
    },
  ];

  return (
    <section id="journal" className="mx-auto max-w-[1440px] px-6 py-24 sm:px-10 lg:px-20">
      <div className="mb-12 flex items-end justify-between"><div><p className="mono mb-4 text-[10px] uppercase tracking-[.3em] text-[#af4d28]">03 / From the journal</p><h2 className="serif text-5xl sm:text-6xl">Notes from the<br /><span className="italic text-[#af4d28]">flower room.</span></h2></div><button type="button" onClick={() => setShowNotes(true)} className="group hidden items-center gap-3 border-b border-[#af4d28] pb-2 text-[10px] uppercase tracking-[.18em] sm:flex" data-testid="button-read-journal">Read all notes <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" /></button></div>
      <div className="grid gap-5 md:grid-cols-[1.45fr_1fr_1fr]">
        {notes.map((note, index) => <article key={note.category} className={`group min-h-[245px] overflow-hidden p-7 ${index === 0 ? 'bg-[#3a271b] p-8 text-[#f6ecdd] md:row-span-2' : index === 1 ? 'bg-[#b95f3b] text-[#2f1e16]' : 'bg-[#e1d2bc] text-[#3a271b]'}`}><div className={`flex items-center justify-between ${index === 0 ? 'mb-28' : ''}`}><span className={`mono text-[9px] uppercase tracking-[.18em] ${index === 0 ? 'text-[#dfad57]' : ''}`}>{note.category}</span>{index === 0 && <Sparkles size={18} strokeWidth={1.2} className="text-[#dfad57]" />}</div><h3 className={`serif leading-[.95] ${index === 0 ? 'mt-5 max-w-md text-4xl sm:text-5xl' : 'mt-20 text-3xl'}`}>{note.title}</h3><p className={`mt-8 max-w-sm text-[13px] leading-6 ${index === 0 ? 'text-[#cbb8a2]' : ''}`}>{note.summary}</p><button type="button" onClick={() => setSelectedNote(index)} className={`mt-7 text-[10px] uppercase tracking-[.17em] underline underline-offset-4 ${index === 0 ? 'text-[#dfad57]' : ''}`} data-testid={['button-read-secrets', 'button-read-palette', 'button-read-arrival'][index]}>{note.action}</button></article>)}
      </div>
      {(showNotes || selectedNote !== null) && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#241811]/70 p-4" onClick={() => { setShowNotes(false); setSelectedNote(null); }}><section role="dialog" aria-modal="true" aria-labelledby="journal-dialog-title" className="relative my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto bg-[#f5ecde] p-7 sm:p-10" onClick={(event) => event.stopPropagation()}><button type="button" onClick={() => { setShowNotes(false); setSelectedNote(null); }} className="absolute right-5 top-5 p-2" aria-label="Close journal" data-testid="button-close-journal"><X size={20} /></button>{selectedNote === null ? <><p className="mono text-[9px] uppercase tracking-[.2em] text-[#af4d28]">From the flower room</p><h2 id="journal-dialog-title" className="serif mb-8 mt-2 text-4xl">All notes</h2><div className="space-y-4">{notes.map((note, index) => <button key={note.category} type="button" onClick={() => setSelectedNote(index)} className="block w-full border-t border-[#c9b99e] py-4 text-left" data-testid={`button-open-note-${index}`}><span className="mono text-[9px] uppercase tracking-[.16em] text-[#af4d28]">{note.category}</span><span className="serif mt-2 block text-2xl">{note.title}</span><span className="mt-2 block text-[12px] text-[#806955]">{note.summary}</span></button>)}</div></> : <><button type="button" onClick={() => { setSelectedNote(null); setShowNotes(true); }} className="mono text-[9px] uppercase tracking-[.16em] text-[#af4d28]" data-testid="button-back-to-notes">← All notes</button><p className="mono mt-8 text-[9px] uppercase tracking-[.2em] text-[#af4d28]">{notes[selectedNote].category}</p><h2 id="journal-dialog-title" className="serif mt-3 text-4xl sm:text-5xl">{notes[selectedNote].title}</h2><p className="mt-7 text-[14px] leading-7 text-[#685646]">{notes[selectedNote].body}</p></>}</section></div>}
    </section>
  );
}

function Newsletter() {
  const [email, setEmail] = useState('');
  const [joined, setJoined] = useState(false);
  return <section className="border-y border-[#b59c7d] bg-[#e5d7c2]"><div className="mx-auto flex max-w-[1440px] flex-col justify-between gap-8 px-6 py-14 sm:px-10 lg:flex-row lg:items-center lg:px-20"><div><p className="mono text-[9px] uppercase tracking-[.25em] text-[#af4d28]">A letter from the atelier</p><h2 className="serif mt-3 text-4xl">Good things, occasionally.</h2></div>{joined ? <p className="flex items-center gap-3 text-[13px] text-[#af4d28]" role="status" data-testid="status-newsletter-success"><Check size={17} /> This preview does not save email addresses yet.</p> : <form className="flex w-full max-w-md border-b border-[#78604a] pb-2" onSubmit={(event) => { event.preventDefault(); if (email.includes('@')) setJoined(true); }}><label className="sr-only" htmlFor="newsletter-email">Email address</label><input id="newsletter-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Your email address" className="min-w-0 flex-1 bg-transparent text-[13px] placeholder:text-[#806955] focus:outline-none" data-testid="input-newsletter-email" /><button type="submit" className="mono text-[9px] uppercase tracking-[.17em] text-[#af4d28]" data-testid="button-subscribe">Subscribe</button></form>}</div></section>;
}

function CartDrawer({ cart, open, onClose, onUpdate, onRemove, onCheckout }: { cart: CartLine[]; open: boolean; onClose: () => void; onUpdate: (id: string, delta: number) => void; onRemove: (id: string) => void; onCheckout: () => void }) {
  const total = cart.reduce((sum, line) => sum + line.price * line.quantity, 0);
  return open ? <div className="fixed inset-0 z-40"><button type="button" onClick={onClose} className="cart-veil absolute inset-0 bg-[#241811]/45" aria-label="Close bag overlay" data-testid="button-close-cart-overlay" /><aside className="cart-panel absolute right-0 top-0 flex h-full w-full max-w-[470px] flex-col bg-[#f5ecde] shadow-2xl"><div className="flex items-center justify-between border-b border-[#c9b99e] px-6 py-6"><div><p className="mono text-[9px] uppercase tracking-[.2em] text-[#af4d28]">Your edit</p><h2 className="serif mt-1 text-3xl">The bag <span className="text-[#af4d28]">({cart.length})</span></h2></div><button type="button" onClick={onClose} className="rounded-sm p-2 hover:bg-[#e8dcca]" aria-label="Close bag" data-testid="button-close-cart"><X size={21} strokeWidth={1.3} /></button></div><div className="flex-1 overflow-y-auto px-6 py-5">{cart.length === 0 ? <div className="flex h-full flex-col items-center justify-center text-center"><div className="serif text-5xl italic text-[#af4d28]">Oh.</div><p className="mt-4 text-[13px] text-[#806955]">Your bag is waiting to be composed.</p><button type="button" onClick={onClose} className="mt-7 border-b border-[#af4d28] pb-1 text-[10px] uppercase tracking-[.18em] text-[#af4d28]" data-testid="button-browse-from-empty">Browse the collection</button></div> : <div className="space-y-5">{cart.map((line) => <div key={line.id} className="flex gap-4 border-b border-[#dbcdb9] pb-5" data-testid={`row-cart-${line.id}`}><img src={line.image} alt="" className="h-24 w-20 object-cover" /><div className="min-w-0 flex-1"><div className="flex justify-between gap-3"><h3 className="serif text-xl leading-none">{line.name}</h3><p className="mono text-[11px]">{money(line.price * line.quantity)}</p></div><p className="mt-2 text-[10px] text-[#806955]">{line.size}</p><div className="mt-4 flex items-center justify-between"><div className="flex items-center border border-[#c9b99e]"><button type="button" onClick={() => onUpdate(line.id, -1)} className="p-1.5" aria-label={`Decrease ${line.name}`} data-testid={`button-decrease-${line.id}`}><Minus size={13} /></button><span className="mono w-7 text-center text-[10px]" data-testid={`text-quantity-${line.id}`}>{line.quantity}</span><button type="button" onClick={() => onUpdate(line.id, 1)} className="p-1.5" aria-label={`Increase ${line.name}`} data-testid={`button-increase-${line.id}`}><Plus size={13} /></button></div><button type="button" onClick={() => onRemove(line.id)} className="flex items-center gap-1 text-[9px] uppercase tracking-[.12em] text-[#9a846e] hover:text-[#af4d28]" data-testid={`button-remove-${line.id}`}><Trash2 size={13} /> Remove</button></div></div></div>)}</div>}</div>{cart.length > 0 && <div className="border-t border-[#c9b99e] px-6 py-6"><div className="flex justify-between"><span className="mono text-[10px] uppercase tracking-[.15em]">Subtotal</span><span className="serif text-2xl" data-testid="text-cart-total">{money(total)}</span></div><p className="mt-2 text-[10px] text-[#806955]">Shipping and handwritten note options calculated at checkout.</p><button type="button" onClick={onCheckout} className="mt-6 flex w-full items-center justify-center gap-3 bg-[#af4d28] py-4 text-[11px] uppercase tracking-[.2em] text-[#fff2e3] transition-colors hover:bg-[#873b23]" data-testid="button-proceed-checkout">Proceed to checkout <ArrowRight size={16} /></button></div>}</aside></div> : null;
}

function Checkout({ cart, onClose, onComplete }: { cart: CartLine[]; onClose: () => void; onComplete: () => void }) {
  const [submitted, setSubmitted] = useState(false);
  const total = cart.reduce((sum, line) => sum + line.price * line.quantity, 0);
  if (submitted) return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241811]/70 p-5"><div className="relative w-full max-w-lg bg-[#f5ecde] px-7 py-12 text-center sm:px-14"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[#af4d28] text-[#af4d28]"><Check size={28} strokeWidth={1.3} /></div><p className="mono mt-7 text-[9px] uppercase tracking-[.25em] text-[#af4d28]">Demo preview complete</p><h2 className="serif mt-3 text-5xl leading-none">A beautiful<br /><span className="italic text-[#af4d28]">arrival awaits.</span></h2><p className="mx-auto mt-6 max-w-sm text-[13px] leading-6 text-[#806955]">This was only a preview. No order was sent or saved, and your bag is still here.</p><button type="button" onClick={onComplete} className="mt-9 border-b border-[#af4d28] pb-2 text-[10px] uppercase tracking-[.18em] text-[#af4d28]" data-testid="button-finish-order">Return to the bag</button></div></div>;
  return <div className="fixed inset-0 z-50 overflow-y-auto bg-[#241811]/70 p-4 sm:p-8"><div className="mx-auto max-w-4xl bg-[#f5ecde]"><div className="flex items-center justify-between border-b border-[#c9b99e] px-6 py-5 sm:px-10"><div><p className="mono text-[9px] uppercase tracking-[.2em] text-[#af4d28]">The final detail</p><h2 className="serif mt-1 text-3xl">Checkout</h2></div><button type="button" onClick={onClose} className="rounded-sm p-2" aria-label="Close checkout" data-testid="button-close-checkout"><X size={21} strokeWidth={1.3} /></button></div><div className="flex border-b border-[#c9b99e] bg-[#eee2d1] px-6 py-3 sm:px-10"><span className="mono text-[9px] uppercase tracking-[.17em] text-[#af4d28]">01 / details</span><span className="mx-3 text-[#b9a38a]">—</span><span className="mono text-[9px] uppercase tracking-[.17em] text-[#806955]">02 / composition</span><span className="mx-3 text-[#b9a38a]">—</span><span className="mono text-[9px] uppercase tracking-[.17em] text-[#806955]">03 / arrival</span></div><form onSubmit={(event) => { event.preventDefault(); setSubmitted(true); }} className="grid gap-12 px-6 py-8 sm:px-10 lg:grid-cols-[1.1fr_.9fr]"><div><p className="mono mb-6 text-[10px] uppercase tracking-[.2em]">01 / Your details</p><div className="grid gap-5 sm:grid-cols-2"><label className="sm:col-span-2"><span className="mb-2 block text-[11px] text-[#685646]">Full name</span><input required name="name" className="w-full border-b border-[#c9b99e] bg-transparent py-2 text-[13px] focus:border-[#af4d28] focus:outline-none" data-testid="input-checkout-name" /></label><label><span className="mb-2 block text-[11px] text-[#685646]">Email</span><input required type="email" name="email" className="w-full border-b border-[#c9b99e] bg-transparent py-2 text-[13px] focus:border-[#af4d28] focus:outline-none" data-testid="input-checkout-email" /></label><label><span className="mb-2 block text-[11px] text-[#685646]">Phone</span><input required type="tel" name="phone" className="w-full border-b border-[#c9b99e] bg-transparent py-2 text-[13px] focus:border-[#af4d28] focus:outline-none" data-testid="input-checkout-phone" /></label></div><p className="mono mb-6 mt-12 text-[10px] uppercase tracking-[.2em]">02 / Delivery note</p><label><span className="mb-2 block text-[11px] text-[#685646]">Where should we send it?</span><textarea required name="address" rows={3} placeholder="Address, city, postal code" className="w-full resize-none border-b border-[#c9b99e] bg-transparent py-2 text-[13px] placeholder:text-[#9a846e] focus:border-[#af4d28] focus:outline-none" data-testid="input-checkout-address" /></label><label className="mt-5 block"><span className="mb-2 block text-[11px] text-[#685646]">A message for the card <span className="text-[#9a846e]">(optional)</span></span><textarea name="message" rows={2} placeholder="Something only they would understand" className="w-full resize-none border-b border-[#c9b99e] bg-transparent py-2 text-[13px] placeholder:text-[#9a846e] focus:border-[#af4d28] focus:outline-none" data-testid="input-checkout-message" /></label></div><div className="self-start border border-[#c9b99e] bg-[#eee2d1] p-5 sm:p-7"><p className="mono text-[10px] uppercase tracking-[.2em]">Your composition</p><div className="mt-6 space-y-4">{cart.map((line) => <div className="flex justify-between gap-3 text-[12px]" key={line.id}><span>{line.name} <span className="text-[#9a846e]">× {line.quantity}</span></span><span className="mono text-[10px]">{money(line.price * line.quantity)}</span></div>)}</div><div className="mt-7 border-t border-[#c9b99e] pt-5"><div className="flex justify-between items-end"><span className="mono text-[10px] uppercase tracking-[.15em]">Total</span><span className="serif text-3xl" data-testid="text-checkout-total">{money(total)}</span></div><p className="mt-2 text-[10px] leading-4 text-[#806955]">This is a presentation checkout. No payment is taken.</p></div><button type="submit" className="mt-7 w-full bg-[#af4d28] py-4 text-[10px] uppercase tracking-[.2em] text-[#fff2e3] hover:bg-[#873b23]" data-testid="button-place-order">Place the order</button></div></form></div></div>;
}

function Footer() {
  return <footer className="bg-[#241811] px-6 py-14 text-[#e6d7c4] sm:px-10 lg:px-20"><div className="mx-auto grid max-w-[1440px] gap-12 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]"><div><div className="serif text-4xl italic">Foli <span className="script text-[#d9a348]">FLORA</span></div><p className="mt-5 max-w-xs text-[12px] leading-6 text-[#ad9882]">A small atelier for generous gestures, beautiful arrivals, and the things we keep.</p></div><div><p className="mono mb-4 text-[9px] uppercase tracking-[.2em] text-[#d9a348]">Explore</p><div className="space-y-3 text-[12px] text-[#c5b29c]"><a href="#collections" className="block hover:text-[#d9a348]" data-testid="link-footer-collections">Collections</a><a href="#story" className="block hover:text-[#d9a348]" data-testid="link-footer-story">Our story</a><a href="#journal" className="block hover:text-[#d9a348]" data-testid="link-footer-journal">The journal</a></div></div><div><p className="mono mb-4 text-[9px] uppercase tracking-[.2em] text-[#d9a348]">Visit</p><p className="text-[12px] leading-6 text-[#c5b29c]">By appointment<br />Brooklyn, New York<br />Tue–Sat, 10–6</p></div><div><p className="mono mb-4 text-[9px] uppercase tracking-[.2em] text-[#d9a348]">Write to us</p><a href="mailto:hello@foliflora.com" className="text-[12px] text-[#c5b29c] hover:text-[#d9a348]" data-testid="link-footer-email">hello@foliflora.com</a><div className="mt-4 flex gap-4 text-[11px] text-[#c5b29c]"><a href="#top" className="hover:text-[#d9a348]" data-testid="link-instagram">Instagram</a><a href="#top" className="hover:text-[#d9a348]" data-testid="link-pinterest">Pinterest</a></div></div></div><div className="mx-auto mt-14 flex max-w-[1440px] justify-between border-t border-[#5a4030] pt-5 text-[9px] text-[#8e7863]"><span>© 2025 Foli FLORA</span><span className="mono uppercase tracking-[.16em]">Made slowly, given generously</span></div></footer>;
}

function Home() {
  const [splash, setSplash] = useState(true);
  const [menu, setMenu] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [location, navigate] = useLocation();
  const [cart, setCart] = useState<CartLine[]>(() => {
    try {
      return restoreCart(localStorage.getItem('foli-flora-cart'));
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('foli-flora-cart', JSON.stringify(cart));
    } catch {
      // Keep the in-memory cart usable when browser storage is unavailable.
    }
  }, [cart]);
  const addToCart = (product: Product) => { setCart((current) => { const existing = current.find((line) => line.id === product.id); return existing ? current.map((line) => line.id === product.id ? { ...line, quantity: line.quantity + 1 } : line) : [...current, { ...product, quantity: 1 }]; }); setCartOpen(true); };
  const addFlowerBagToCart = (stems: number) => {
    const product = products.find((item) => item.id === 'flower-bag');
    if (!product) return;
    const customLine: CartLine = { ...product, id: `flower-bag-${stems}`, price: flowerBagPrice(stems), size: `${stems} stems · custom`, note: `${stems} flowers composed in the signature black bag.`, quantity: 1 };
    setCart((current) => {
      const existing = current.find((line) => line.id === customLine.id);
      return existing ? current.map((line) => line.id === customLine.id ? { ...line, quantity: line.quantity + 1 } : line) : [...current, customLine];
    });
    setCartOpen(true);
  };
  const addRoseFlowesToCart = (stems: number) => {
    const product = products.find((item) => item.id === 'rose-flowes');
    if (!product) return;
    const customLine: CartLine = { ...product, id: `rose-flowes-${stems}`, price: roseFlowesPrice(stems), size: `${stems} stems · custom`, note: `${stems} roses composed in the pastel ROSE FLOWES bouquet.`, quantity: 1 };
    setCart((current) => {
      const existing = current.find((line) => line.id === customLine.id);
      return existing ? current.map((line) => line.id === customLine.id ? { ...line, quantity: line.quantity + 1 } : line) : [...current, customLine];
    });
    setCartOpen(true);
  };
  const updateCart = (id: string, delta: number) => setCart((current) => current.flatMap((line) => line.id === id ? (line.quantity + delta > 0 ? [{ ...line, quantity: line.quantity + delta }] : []) : [line]));
  const removeCart = (id: string) => setCart((current) => current.filter((line) => line.id !== id));
  const closeCheckout = () => { setCheckout(false); setCartOpen(false); };
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const isFlowerBagPage = location === '/flower-bag';
  const isRoseFlowesPage = location === '/rose-flowes';
  const isDetailPage = isFlowerBagPage || isRoseFlowesPage;
  const homeHref = import.meta.env.BASE_URL;
  const pageAnchor = (id: string) => isDetailPage ? `${homeHref}#${id}` : `#${id}`;
  const openProduct = (product: Product) => { if (product.id === 'flower-bag') navigate('/flower-bag'); else if (product.id === 'rose-flowes') navigate('/rose-flowes'); else addToCart(product); };
  const focusSearch = () => {
    if (isDetailPage) navigate('/');
    window.setTimeout(() => {
      const input = document.getElementById('input-search-products');
      input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input?.focus({ preventScroll: true });
    }, 0);
  };
  return <div className="grain min-h-[100dvh] bg-[#f0e8d9] text-[#3a271b]">{splash && <AppSplash onDone={() => setSplash(false)} />}<Header cartCount={cartCount} onCart={() => setCartOpen(true)} onMenu={() => setMenu(true)} onSearch={focusSearch} detailPage={isDetailPage} />{menu && <div className="fixed inset-0 z-[35] bg-[#2b1c15] p-8 text-[#f3e7d4] lg:hidden"><button type="button" onClick={() => setMenu(false)} className="absolute right-7 top-7 p-2" aria-label="Close menu" data-testid="button-close-menu"><X /></button><div className="mt-20 flex flex-col gap-7"><a href={pageAnchor('collections')} onClick={() => setMenu(false)} className="serif text-5xl" data-testid="link-mobile-collections">Collections</a><a href={pageAnchor('story')} onClick={() => setMenu(false)} className="serif text-5xl" data-testid="link-mobile-story">Our story</a><a href={pageAnchor('journal')} onClick={() => setMenu(false)} className="serif text-5xl" data-testid="link-mobile-journal">The journal</a></div></div>}<main>{isFlowerBagPage ? <FlowerBagDetail onBack={() => navigate('/')} onAdd={addFlowerBagToCart} /> : isRoseFlowesPage ? <RoseFlowesDetail onBack={() => navigate('/')} onAdd={addRoseFlowesToCart} /> : <><Hero onBrowse={() => document.getElementById('collections')?.scrollIntoView({ behavior: 'smooth' })} /><ProductSection onAdd={addToCart} onOpenProduct={openProduct} /><Story /><Journal /><Newsletter /></>}</main><Footer /><CartDrawer cart={cart} open={cartOpen} onClose={() => setCartOpen(false)} onUpdate={updateCart} onRemove={removeCart} onCheckout={() => { setCartOpen(false); setCheckout(true); }} />{checkout && <Checkout cart={cart} onClose={closeCheckout} onComplete={closeCheckout} />}</div>;
}

function Router() {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}><Switch><Route path="/" component={Home} /><Route path="/flower-bag" component={Home} /><Route path="/rose-flowes" component={Home} /><Route component={NotFound} /></Switch></ErrorBoundary>;
}

const queryClient = new QueryClient();
function App() {
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter><Toaster /></TooltipProvider></QueryClientProvider>;
}

export default App;