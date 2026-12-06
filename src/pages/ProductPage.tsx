import React, { useState, useEffect } from 'react';
import { ProductSpec, lookupPincode, type Product } from '../data/mock';
import { resolveStorefrontProduct, useCatalogue } from '../data/useCatalogue';
import { NotFoundPage } from './NotFoundPage';
import { useCart } from '../context/CartContext';
import {
  ChevronRight,
  Share2,
  ChevronDown,
  ChevronLeft,
  MapPin,
  Minus,
  Plus,
  Sun,
  Zap,
  Snowflake,
  Wind,
  Shield,
  Leaf,
  X,
  Droplets,
  Thermometer,
  Weight,
} from 'lucide-react';
import { OptimizedImage } from '../components/OptimizedImage';
import { track } from '../lib/track';
import { waLink } from '../lib/wa';
import { useLanguage } from '../context/LanguageContext';
import { StarRating } from '../components/StarRating';

interface ProductPageProps {
  slug?: string;
  onShowToast?: (message: string) => void;
}

const PRODUCE_CAPACITY = /^(Tomatoes|Green peas|Lady's finger|Spinach)\b/;

function SpecRows({ rows, groupProduce = false }: { rows: ProductSpec[]; groupProduce?: boolean }) {
  const produceStart = groupProduce ? rows.findIndex((row) => PRODUCE_CAPACITY.test(row.label)) : -1;

  return (
    <>
      {rows.map((spec, index) => (
        <React.Fragment key={spec.label}>
          {index === produceStart && (
            <p className="pt-2 font-heading text-[11px] font-bold uppercase tracking-wider text-ink-60">
              Storage capacity (by produce)
            </p>
          )}
          <div className="flex items-start justify-between gap-4 border-b border-ink/5 py-1.5">
            <span className="text-ink-60">{spec.label}</span>
            <span className="max-w-[60%] text-right font-heading font-semibold text-ink">{spec.value}</span>
          </div>
        </React.Fragment>
      ))}
    </>
  );
}

export const ProductPage: React.FC<ProductPageProps> = ({ slug = 'coldeasy-box', onShowToast }) => {
  const { products, source } = useCatalogue();
  const resolved = resolveStorefrontProduct(source, products, slug);
  if (resolved === 'missing') return <NotFoundPage />;
  if (resolved === 'loading') {
    return <p className="px-4 py-16 text-center text-sm text-ink-60">Loading…</p>;
  }
  return <ProductPageBody slug={slug} onShowToast={onShowToast} product={resolved} />;
};

const ProductPageBody: React.FC<ProductPageProps & { product: Product }> = ({ onShowToast, product }) => {
  const { t } = useLanguage();
  const baseProduct = product;

  const { addToCart, buyNow, setIsCartOpen } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [pincode, setPincode] = useState('');
  const [pinResult, setPinResult] = useState<
    | { status: 'ok'; city: string; state: string; days: string }
    | { status: 'no' }
    | { status: 'invalid' }
    | null
  >(null);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [activeFeature, setActiveFeature] = useState<string | null>(null);

  // AutoBox Variant Switch: Solar vs AC Grid
  const isAutoBox = baseProduct.id.includes('autobox');
  const [powerVariant, setPowerVariant] = useState<'solar' | 'grid'>('solar');
  const forVariant = (rows?: ProductSpec[]) =>
    (rows ?? []).filter((row) => !row.variant || row.variant === powerVariant);

  // Accordion state: exactly 3 accordions (Measurements, Features & Specs, Materials & Care)
  const [openAccordions, setOpenAccordions] = useState<{ [key: string]: boolean }>({
    measurements: true,
    features: false,
    materials: false,
  });

  const toggleAccordion = (key: string) => {
    setOpenAccordions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Compute pricing and highlights based on variant for AutoBox
  const displayPrice = baseProduct.price;

  const activeHighlights = (baseProduct.highlights || [])
    .filter((h) => !h.includes('[TBC]') && !h.includes('[CONFIRM]'))
    .map((h) => {
    if (isAutoBox) {
      if (powerVariant === 'solar') {
        if (h.includes('POWERED')) return 'SOLAR POWERED (Runs on clean, renewable solar energy)';
      } else {
        if (h.includes('POWERED')) return 'GRID POWERED (Runs on Electricity)';
      }
    }
    return h;
  });

  // Track product view
  useEffect(() => {
    track('view_item', {
      item_id: baseProduct.id,
      item_name: baseProduct.name,
      price: displayPrice || 0,
      currency: 'INR',
    });
  }, [baseProduct.id, baseProduct.name, displayPrice]);

  // Reset selected gallery thumbnail when switching product or power variant
  useEffect(() => {
    setSelectedImageIndex(0);
    setLightboxOpen(false);
    setActiveFeature(null);
  }, [baseProduct.id, powerVariant]);

  // Gallery items (variant-aware for AutoBox Solar vs AC Grid)
  const variantGallery = isAutoBox
    ? baseProduct.images.variantGalleries?.[powerVariant]
    : undefined;

  const galleryItems =
    variantGallery && variantGallery.length > 0
      ? variantGallery
      : baseProduct.images.gallery && baseProduct.images.gallery.length > 0
        ? baseProduct.images.gallery
        : [
            {
              id: 'main',
              url: baseProduct.images.main.url,
              label: baseProduct.images.main.label,
              sublabel: baseProduct.images.main.sublabel,
            },
            {
              id: 'hover',
              url: baseProduct.images.hover.url,
              label: baseProduct.images.hover.label,
              sublabel: baseProduct.images.hover.sublabel,
            },
          ];

  const currentItem = galleryItems[selectedImageIndex] || galleryItems[0];
  const hasPrice = displayPrice !== null;
  const catalogueStatus = baseProduct.offers?.find((offer) => offer.sku === baseProduct.sku)?.status ?? baseProduct.offers?.[0]?.status;
  const enquireOnly = catalogueStatus === 'enquire_only';
  const isAvailableForPurchase = baseProduct.inStock && hasPrice && !enquireOnly;
  const descriptionKey = `product.desc.${baseProduct.id}`;
  const translatedDescription = t(descriptionKey);
  const description = translatedDescription === descriptionKey ? baseProduct.shortDescription : translatedDescription;
  const heroLead = description.split(/(?<=\.)\s/)[0] || description;
  const seecHeadline =
    baseProduct.seecSection?.headline ||
    'Powered by Structurally Enhanced Evaporative Cooling Technology';
  const seecCopy =
    baseProduct.seecSection?.copy ||
    'ColdEasy uses passive Structurally Enhanced Evaporative Cooling (SEEC) physics to create a temperature-controlled, high-humidity microclimate without compressors, chemical refrigerants, or electricity.';
  const seecSplit = seecCopy.indexOf('. ');
  const seecLead = seecSplit > 0 ? seecCopy.slice(0, seecSplit + 1) : seecCopy;
  const seecRest = seecSplit > 0 ? seecCopy.slice(seecSplit + 2) : '';
  const savings =
    baseProduct.mrp != null && displayPrice != null ? baseProduct.mrp - displayPrice : null;

  const highlightStats = [
    ...activeHighlights.flatMap((item) =>
      /faster cooling/i.test(item) ? [{ value: '3.5x', label: t('product.stat.cooling') }] : [],
    ),
    ...activeHighlights.flatMap((item) =>
      /cooling delta/i.test(item) ? [{ value: '12°C', label: t('product.stat.delta') }] : [],
    ),
    ...activeHighlights.flatMap((item) =>
      /relative humidity/i.test(item) ? [{ value: '90%', label: t('product.stat.humidity') }] : [],
    ),
    ...activeHighlights.flatMap((item) =>
      /^capacity/i.test(item)
        ? [{ value: item.replace(/^capacity\s*/i, ''), label: t('product.stat.capacity') }]
        : [],
    ),
  ];

  const highlightChips = [
    ...activeHighlights.flatMap((item) => {
      if (!/^capacity/i.test(item)) return [];
      return [{ label: t('product.stat.capacity'), value: item.replace(/^capacity\s*/i, '') }];
    }),
    ...(activeHighlights.some((item) => /water-based/i.test(item))
      ? [{ label: t('product.chip.cooling'), value: t('product.chip.water') }]
      : []),
    ...(baseProduct.highlights || []).flatMap((item) => {
      if (!item.includes('[TBC]') || !/tomato|spinach/i.test(item)) return [];
      return [{ label: item.replace(/\s*\[TBC]\s*/i, '').trim(), value: t('product.to_add') }];
    }),
  ];

  const boxFeatures =
    baseProduct.id === 'coldeasy-box'
      ? [
          {
            icon: Snowflake,
            title: t('product.feature.cold'),
            body: t('product.feature.cold_sub'),
            detail: t('product.feature.cold_desc'),
          },
          {
            icon: Wind,
            title: t('product.feature.vent'),
            body: t('product.feature.vent_sub'),
            detail: t('product.feature.vent_desc'),
          },
          {
            icon: Shield,
            title: t('product.feature.durable'),
            body: t('product.feature.durable_sub'),
            detail: t('product.feature.durable_desc'),
          },
          {
            icon: Leaf,
            title: t('product.feature.life'),
            body: t('product.feature.life_sub'),
            detail: t('product.feature.life_desc'),
          },
        ]
      : [];

  const featured = boxFeatures.find((feature) => feature.title === activeFeature) ?? null;

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxOpen(false);
      if (event.key === 'ArrowRight') {
        setSelectedImageIndex((index) => (index + 1) % galleryItems.length);
      }
      if (event.key === 'ArrowLeft') {
        setSelectedImageIndex((index) => (index - 1 + galleryItems.length) % galleryItems.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, galleryItems.length]);

  const showPhoto = (step: number) => {
    setSelectedImageIndex((index) => (index + step + galleryItems.length) % galleryItems.length);
  };

  // Amazon-style Share handler
  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/products/${baseProduct.slug}`;
    const shareText = `Check out ${baseProduct.name} on ColdEasy: ${shareUrl}`;

    track('share_product', {
      item_id: baseProduct.id,
      item_name: baseProduct.name,
    });

    if (navigator.share) {
      try {
        await navigator.share({
          title: baseProduct.name,
          text: shareText,
          url: shareUrl,
        });
      } catch {
        await navigator.clipboard.writeText(shareText);
        onShowToast?.('Link copied to clipboard!');
      }
    } else {
      await navigator.clipboard.writeText(shareText);
      onShowToast?.('Link copied to clipboard!');
    }
  };

  useEffect(() => {
    setQuantity(1);
    setBulkOpen(false);
    setPincode('');
    setPinResult(null);
  }, [baseProduct.id]);

  useEffect(() => {
    if (!bulkOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBulkOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bulkOpen]);

  const changeQuantity = (delta: number) => {
    setQuantity((current) => {
      const count = Math.min(10, Math.max(1, current + delta));
      if (count >= 10 && current < 10) setBulkOpen(true);
      return count;
    });
  };

  const handleBuyNow = () => {
    if (isAvailableForPurchase && displayPrice !== null) {
      buyNow(baseProduct.id, quantity, isAutoBox ? powerVariant : undefined);
    }
  };

  const handleCheckPincode = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = pincode.replace(/\D/g, '');
    if (clean.length !== 6) {
      setPinResult({ status: 'invalid' });
      return;
    }
    const info = lookupPincode(clean);
    track('pincode_check', {
      pincode: clean,
      serviceable: info.serviceable,
      item_id: baseProduct.id,
    });
    if (info.serviceable) {
      setPinResult({
        status: 'ok',
        city: info.city,
        state: info.state,
        days: info.estimateDays,
      });
    } else {
      setPinResult({ status: 'no' });
    }
  };

  const handleAddToCart = () => {
    if (!isAvailableForPurchase) return;
    addToCart(baseProduct.id, quantity, isAutoBox ? powerVariant : undefined);
    setIsCartOpen(true);
    onShowToast?.(t('product.added', { count: quantity, name: baseProduct.name }));
  };

  return (
    <div className="page-wash w-full pb-24 md:pb-20">
      {/* Breadcrumb */}
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-6 pb-2">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-xs font-heading font-medium text-ink-60"
        >
          <a href="/" className="hover:text-leaf transition-colors">
            Home
          </a>
          <ChevronRight className="w-3.5 h-3.5 text-ink-40" />
          <a href="/products" className="hover:text-leaf transition-colors">
            Products
          </a>
          <ChevronRight className="w-3.5 h-3.5 text-ink-40" />
          <span className="text-ink font-bold">{baseProduct.name}</span>
        </nav>
      </div>

      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 mt-6">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-10">
          <div>
            <div className="relative flex items-center justify-center overflow-hidden">
              {currentItem?.url ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="product-image-stage group relative block aspect-[4/3] w-full cursor-zoom-in overflow-hidden rounded-[28px] bg-white"
                  aria-label={t('product.enlarge')}
                >
                  <OptimizedImage
                    src={currentItem.url}
                    alt={currentItem.label || baseProduct.name}
                    className="absolute inset-0 h-full w-full object-contain"
                    width={currentItem.width ?? 1400}
                    height={currentItem.height ?? 1050}
                    loading={baseProduct.omitMarketing ? 'lazy' : 'eager'}
                  />
                  <span className="absolute bottom-4 right-4 rounded-full bg-white/90 px-3 py-1 font-heading text-xs font-bold uppercase tracking-wider text-ink opacity-0 shadow-sm transition-opacity duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-100">
                    {t('product.enlarge')}
                  </span>
                </button>
              ) : (
                <div className="w-full rounded-[28px] bg-white p-8 text-center">
                  <p className="font-heading text-sm font-bold uppercase tracking-wider text-ink">
                    {t('product.images_soon')}
                  </p>
                  <p className="mt-2 text-xs text-ink-60">{baseProduct.name}</p>
                </div>
              )}
            </div>

            {galleryItems.length > 1 && (
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                {galleryItems.map((item, index) => (
                  <button
                    key={item.id || item.url}
                    type="button"
                    onMouseEnter={() => setSelectedImageIndex(index)}
                    onFocus={() => setSelectedImageIndex(index)}
                    onClick={() => setSelectedImageIndex(index)}
                    aria-label={item.label || baseProduct.name}
                    aria-pressed={index === selectedImageIndex}
                    className={`h-16 w-16 overflow-hidden rounded-2xl border bg-white p-1 transition-[border-color,box-shadow] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-leaf ${
                      index === selectedImageIndex
                        ? 'border-leaf ring-2 ring-leaf/30'
                        : 'border-ink/10'
                    }`}
                  >
                    <img src={item.thumbUrl || item.url} alt="" width={item.width} height={item.height} loading="lazy" className="h-full w-full object-contain" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:pt-4">
            <div>
              <div className="flex items-start justify-between gap-4">
                <h1 className="font-heading text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
                  {baseProduct.name}
                </h1>

                <button
                  type="button"
                  onClick={handleShare}
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink/70 transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white hover:text-leaf"
                  aria-label={t('product.share')}
                  title={t('product.share')}
                >
                  <Share2 className="h-5 w-5" />
                </button>
              </div>

              {typeof baseProduct.rating === 'number' && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <StarRating rating={baseProduct.rating} />
                  <span className="font-body text-sm text-ink-60">{t('product.verified_rating')}</span>
                </div>
              )}

              {/* AutoBox Variant Switch: Solar vs AC Grid Toggle */}
              {isAutoBox && (
                <div className="mt-6 p-4 rounded-2xl bg-sand/60 border border-ink/10">
                  <div className="text-xs font-heading font-bold uppercase tracking-wider text-ink mb-2">
                    Power Configuration
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPowerVariant('solar')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-heading font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        powerVariant === 'solar'
                          ? 'bg-leaf text-white shadow-xs'
                          : 'bg-white text-ink border border-ink/10 hover:bg-sand'
                      }`}
                    >
                      <Sun className="w-4 h-4" />
                      <span>Solar Powered</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPowerVariant('grid')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-heading font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        powerVariant === 'grid'
                          ? 'bg-leaf text-white shadow-xs'
                          : 'bg-white text-ink border border-ink/10 hover:bg-sand'
                      }`}
                    >
                      <Zap className="w-4 h-4" />
                      <span>AC Grid</span>
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] text-ink-60 font-body">
                    {powerVariant === 'solar'
                      ? 'Includes solar charging system for off-grid operations.'
                      : 'Standard AC wall grid powered automated controller.'}
                  </p>
                </div>
              )}

              <p className="mt-4 max-w-md font-body text-base leading-relaxed text-ink-70">{heroLead}</p>
            </div>

            <div className="mt-6 rounded-[24px] border border-ink/10 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline gap-3">
                {hasPrice ? (
                  <span className="font-heading text-4xl font-extrabold text-ink">
                    ₹{displayPrice!.toLocaleString('en-IN')}
                  </span>
                ) : (
                  <span className="rounded-full bg-leaf-light px-4 py-1.5 font-heading text-base font-bold text-leaf">
                    {t('product.price_soon')}
                  </span>
                )}
                {baseProduct.mrp != null && (
                  <span className="font-heading text-lg font-medium text-ink-60 line-through">
                    ₹{baseProduct.mrp.toLocaleString('en-IN')}
                  </span>
                )}
                {!baseProduct.omitMarketing && savings != null && savings > 0 && (
                  <span className="font-heading text-sm font-bold text-leaf">
                    {t('product.save_label', { amount: savings.toLocaleString('en-IN') })}
                  </span>
                )}
              </div>

              <p className="mt-3 flex items-center gap-2 font-body text-sm text-ink-70">
                <span
                  className={`h-2 w-2 rounded-full ${baseProduct.inStock ? 'bg-leaf' : 'bg-chilli'}`}
                />
                {catalogueStatus === 'coming_soon' && baseProduct.omitMarketing ? t('common.coming_soon') : baseProduct.inStock ? t('product.in_stock') : t('product.quiet_stock')}
              </p>

              {enquireOnly ? (
                <a className="mt-5 inline-block w-full rounded-full bg-leaf px-8 py-4 text-center font-heading text-sm font-bold uppercase tracking-wider text-white" href={`/enquiry/bulk?product=${baseProduct.slug}`}>
                  Request a quotation
                </a>
              ) : isAvailableForPurchase ? (
                <div className="mt-5 space-y-3">
                  <div className="flex h-12 w-fit items-center justify-between rounded-full border border-ink/15 bg-sand px-2">
                    <button
                      type="button"
                      onClick={() => changeQuantity(-1)}
                      className="grid h-9 w-9 place-items-center rounded-full text-ink hover:text-leaf disabled:opacity-40"
                      aria-label={t('product.qty_decrease')}
                      disabled={quantity <= 1}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-8 text-center font-heading text-sm font-bold text-ink">{quantity}</span>
                    <button
                      type="button"
                      onClick={() => changeQuantity(1)}
                      className="grid h-9 w-9 place-items-center rounded-full text-ink hover:text-leaf disabled:opacity-40"
                      aria-label={t('product.qty_increase')}
                      disabled={quantity >= 10}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleAddToCart}
                      className="buy-press h-12 cursor-pointer whitespace-nowrap rounded-full border border-ink/15 bg-white px-6 font-heading text-sm font-extrabold uppercase tracking-wider text-ink transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-sand"
                    >
                      {t('product.add_to_cart')}
                    </button>
                    <button
                      type="button"
                      onClick={handleBuyNow}
                      className="buy-press h-12 cursor-pointer whitespace-nowrap rounded-full bg-leaf px-6 font-heading text-sm font-extrabold uppercase tracking-wider text-white shadow-md transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-leaf/90"
                    >
                      {t('product.buy_now')}
                    </button>
                  </div>
                <form onSubmit={handleCheckPincode} className="border-t border-ink/10 pt-4">
                  <label htmlFor="delivery-pin" className="flex items-center gap-2 font-heading text-xs font-bold uppercase tracking-wider text-ink">
                    <MapPin className="h-4 w-4 text-sky" />
                    {t('product.pin_title')}
                  </label>
                  <div className="mt-3 flex gap-2">
                    <input
                      id="delivery-pin"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pincode}
                      onChange={(event) => {
                        setPincode(event.target.value.replace(/\D/g, '').slice(0, 6));
                        setPinResult(null);
                      }}
                      placeholder={t('product.pin_placeholder')}
                      className="h-12 min-w-0 flex-1 rounded-full border border-ink/15 bg-sand px-4 font-body text-sm text-ink outline-none focus:border-leaf"
                    />
                    <button
                      type="submit"
                      className="h-12 shrink-0 cursor-pointer rounded-full border border-ink/15 bg-white px-5 font-heading text-xs font-extrabold uppercase tracking-wider text-ink hover:bg-sand"
                    >
                      {t('product.pin_check')}
                    </button>
                  </div>
                  {pinResult?.status === 'ok' && (
                    <p className="mt-3 rounded-2xl bg-leaf-light px-3 py-2 font-body text-sm text-leaf">
                      {t('product.pin_ok', {
                        city: pinResult.city,
                        state: pinResult.state,
                        days: pinResult.days,
                      })}
                    </p>
                  )}
                  {pinResult?.status === 'no' && (
                    <p className="mt-3 rounded-2xl bg-chilli-light px-3 py-2 font-body text-sm text-chilli">
                      {t('product.pin_no')}{' '}
                      <a
                        href={waLink({ type: 'checkout', summary: `delivery to PIN ${pincode}` })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold underline"
                      >
                        {t('checkout.chat')}
                      </a>
                    </p>
                  )}
                  {pinResult?.status === 'invalid' && (
                    <p className="mt-3 font-body text-sm text-chilli">{t('product.pin_invalid')}</p>
                  )}
                </form>
                </div>
              ) : !baseProduct.inStock ? (
                <div className="space-y-2 text-center">
                  <button
                    disabled
                    className="mt-5 w-full rounded-full bg-ink/10 px-8 py-4 font-heading text-sm font-bold uppercase tracking-wider text-ink-40 cursor-not-allowed"
                  >
                    SOLD OUT
                  </button>
                  <p className="text-xs text-ink-60 font-body">
                    Currently in production. Restock updates sent on WhatsApp.
                  </p>
                </div>
              ) : (
                <a
                  href="https://api.whatsapp.com/send/?phone=919182968542&text&type=phone_number&app_absent=0"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-block w-full rounded-full border-2 border-ink px-8 py-4 text-center font-heading text-sm font-bold uppercase tracking-wider text-ink transition-all hover:bg-[#251A10] hover:text-white"
                >
                  Enquire on WhatsApp
                </a>
              )}
              {isAvailableForPurchase && (
                <a className="mt-2 block text-xs text-ink-60 underline" href={`/enquiry/bulk?product=${baseProduct.slug}`}>
                  Request a quotation
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-16 max-w-[1000px] space-y-16 px-4 sm:mt-20 sm:px-6">
        <section className="text-center" aria-live="polite">
          <h2 className="font-heading text-xs font-bold uppercase tracking-wider text-leaf">
            {featured ? featured.title : t('product.description')}
          </h2>
          <p className="mx-auto mt-5 min-h-24 max-w-2xl font-body text-base leading-relaxed text-ink-80">
            {featured ? featured.detail : description}
          </p>
        </section>

        {boxFeatures.length > 0 && (
          <section className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {boxFeatures.map((feature) => {
              const selected = activeFeature === feature.title;
              return (
                <button
                  key={feature.title}
                  type="button"
                  aria-pressed={selected}
                  onPointerEnter={(event) => {
                    if (event.pointerType === 'mouse') setActiveFeature(feature.title);
                  }}
                  onPointerLeave={(event) => {
                    if (event.pointerType === 'mouse') {
                      setActiveFeature((current) => (current === feature.title ? null : current));
                    }
                  }}
                  onPointerDown={(event) => {
                    if (event.pointerType === 'mouse') return;
                    setActiveFeature((current) => (current === feature.title ? null : feature.title));
                  }}
                  onFocus={() => setActiveFeature(feature.title)}
                  onBlur={() =>
                    setActiveFeature((current) => (current === feature.title ? null : current))
                  }
                  className={`cursor-pointer rounded-2xl px-3 py-4 text-center transition duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:bg-white hover:shadow-[0_12px_28px_rgba(37,26,16,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf ${
                    selected ? '-translate-y-1 bg-white shadow-[0_12px_28px_rgba(37,26,16,0.08)]' : ''
                  }`}
                >
                  <span
                    className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full transition duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      selected ? 'scale-110 bg-leaf text-white' : 'bg-leaf/10 text-leaf'
                    }`}
                  >
                    <feature.icon className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <h3 className="mt-3 font-heading text-sm font-semibold text-ink">{feature.title}</h3>
                  <p className="mt-1 font-body text-sm leading-relaxed text-ink-60">{feature.body}</p>
                </button>
              );
            })}
          </section>
        )}

        {highlightStats.length > 0 && (
          <section className="overflow-hidden rounded-[28px] bg-[#1c3218] px-6 py-8 text-[#F7F4EC] sm:px-10 sm:py-10 dark:bg-[#101a0e] dark:ring-1 dark:ring-[#F7F4EC]/10">
            <div className="max-w-xl">
              <p className="font-heading text-xs font-bold uppercase tracking-wider text-marigold">
                {t('product.highlights_kicker')}
              </p>
              <h2 className="mt-3 font-heading text-3xl font-bold leading-tight sm:text-4xl">
                {t('product.highlights_line')}{' '}
                <span className="text-marigold">{t('product.highlights_em')}</span>
              </h2>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {highlightStats.map((stat) => {
                const StatIcon =
                  stat.label === t('product.stat.cooling')
                    ? Wind
                    : stat.label === t('product.stat.delta')
                      ? Thermometer
                      : stat.label === t('product.stat.humidity')
                        ? Droplets
                        : Weight;
                return (
                  <div key={stat.label} className="rounded-2xl bg-white/10 px-4 py-5">
                    <StatIcon className="h-5 w-5 text-marigold" strokeWidth={1.75} aria-hidden="true" />
                    <p className="mt-4 font-heading text-3xl font-extrabold text-[#F7F4EC] sm:text-4xl">
                      {stat.value}
                    </p>
                    <p className="mt-1 font-body text-sm text-[#F7F4EC]/80">{stat.label}</p>
                  </div>
                );
              })}
            </div>
            {highlightChips.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#F7F4EC]/15 pt-3 sm:grid-cols-4">
                {highlightChips.map((chip) => (
                  <div key={chip.label} className="px-1 py-3">
                    <p className="font-heading text-xs font-bold uppercase tracking-wider text-[#F7F4EC]/70">
                      {chip.label}
                    </p>
                    <p className="mt-1 font-heading text-sm font-bold text-[#F7F4EC]">{chip.value}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {!baseProduct.omitMarketing && <section className="rounded-[28px] border border-ink/10 bg-sand px-6 py-10 sm:px-10 sm:py-12">
          <h3 className="max-w-3xl font-heading text-3xl font-bold leading-[1.1] text-ink sm:text-5xl">
            {seecHeadline}
          </h3>
          <div className="mt-8 grid gap-6 border-t border-ink/15 pt-8 md:grid-cols-2 md:gap-12">
            <p className="border-l-2 border-marigold pl-4 font-heading text-lg font-semibold leading-snug text-ink">
              {seecLead}
            </p>
            {seecRest && (
              <p className="font-body text-base leading-relaxed text-ink/80">{seecRest}</p>
            )}
          </div>
          <a
            href={baseProduct.seecSection?.learnMoreHref || '/science'}
            className="mt-8 inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 font-heading text-xs font-bold uppercase tracking-wider text-cream transition duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-sand"
          >
            <span>{t('product.learn_more')}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </section>}

        <section>
          <h3 className="font-heading text-2xl font-bold text-ink">{t('product.info')}</h3>
          <p className="mt-1 font-body text-xs text-ink-60">{t('product.info_sub')}</p>

          <div className="mt-6 divide-y divide-ink/10">
            {/* Accordion 1: Measurements */}
            <div className="py-4">
              <button
                type="button"
                onClick={() => toggleAccordion('measurements')}
                className="w-full flex items-center justify-between text-left font-heading font-bold text-sm sm:text-base uppercase tracking-wider text-ink py-2 cursor-pointer rounded-xl px-2 transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-sand"
                aria-expanded={openAccordions.measurements}
              >
                <span>Measurements</span>
                <ChevronDown
                  className={`w-5 h-5 text-ink-60 transition-transform ${
                    openAccordions.measurements ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openAccordions.measurements && (
                <div className="pt-3 pb-2 space-y-2 text-xs sm:text-sm font-body">
                  {forVariant(baseProduct.measurements).length > 0 ? (
                    <SpecRows rows={forVariant(baseProduct.measurements)} />
                  ) : (
                    // TODO(client): Technical measurements from coldeasy.in
                    <div className="py-2 text-ink-40">Details coming soon</div>
                  )}
                </div>
              )}
            </div>

            {/* Accordion 2: Features & Specs */}
            <div className="py-4">
              <button
                type="button"
                onClick={() => toggleAccordion('features')}
                className="w-full flex items-center justify-between text-left font-heading font-bold text-sm sm:text-base uppercase tracking-wider text-ink py-2 cursor-pointer rounded-xl px-2 transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-sand"
                aria-expanded={openAccordions.features}
              >
                <span>Features & Specs</span>
                <ChevronDown
                  className={`w-5 h-5 text-ink-60 transition-transform ${
                    openAccordions.features ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openAccordions.features && (
                <div className="pt-3 pb-2 space-y-2 text-xs sm:text-sm font-body">
                  {forVariant(baseProduct.specs).length > 0 ? (
                    <SpecRows rows={forVariant(baseProduct.specs)} groupProduce />
                  ) : (
                    // TODO(client): Features and technical specifications
                    <div className="py-2 text-ink-40">Details coming soon</div>
                  )}
                </div>
              )}
            </div>

            {/* Accordion 3: Materials & Care */}
            <div className="py-4">
              <button
                type="button"
                onClick={() => toggleAccordion('materials')}
                className="w-full flex items-center justify-between text-left font-heading font-bold text-sm sm:text-base uppercase tracking-wider text-ink py-2 cursor-pointer rounded-xl px-2 transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-sand"
                aria-expanded={openAccordions.materials}
              >
                <span>Materials & Care</span>
                <ChevronDown
                  className={`w-5 h-5 text-ink-60 transition-transform ${
                    openAccordions.materials ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openAccordions.materials && (
                <div className="pt-3 pb-2 space-y-2 text-xs sm:text-sm font-body">
                  {forVariant(baseProduct.materialsAndCare).length > 0 ? (
                    <>
                      <SpecRows rows={forVariant(baseProduct.materialsAndCare)} />
                      {baseProduct.id === 'coldeasy-box' && (
                        <p className="pt-2 text-ink-40">
                          HDPE: high-density polyethylene. PP: polypropylene.
                        </p>
                      )}
                    </>
                  ) : (
                    // TODO(client): Materials and cleaning guidelines
                    <div className="py-2 text-ink-40">Details coming soon</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        <p className="text-center font-body text-xs text-ink-40">{t('product.figures_note')}</p>
      </div>

      {bulkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-buy-title"
        >
          <div className="w-full max-w-md rounded-[24px] border border-ink/10 bg-white p-6 text-ink sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <h2 id="bulk-buy-title" className="font-heading text-2xl font-extrabold uppercase tracking-wide">
                {t('product.bulk_title')}
              </h2>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-ink/10 text-ink"
                aria-label={t('product.close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 font-body text-base leading-relaxed text-ink-70">{t('product.bulk_body')}</p>
            <div className="mt-6 flex flex-col gap-3">
              <a
                href={`/enquiry/bulk?product=${encodeURIComponent(baseProduct.id)}&quantity=${quantity}`}
                className="buy-press inline-flex h-12 items-center justify-center rounded-full bg-leaf px-6 font-heading text-sm font-extrabold uppercase tracking-wider text-white"
              >
                {t('product.bulk_contact')}
              </a>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="h-12 rounded-full border border-ink/15 px-6 font-heading text-sm font-extrabold uppercase tracking-wider text-ink"
              >
                {t('product.bulk_keep')}
              </button>
            </div>
          </div>
        </div>
      )}

      {lightboxOpen && currentItem?.url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-leaf/90 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={currentItem.label || baseProduct.name}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white"
            aria-label={t('product.close')}
          >
            <X className="h-5 w-5" />
          </button>
          {galleryItems.length > 1 && (
            <button
              type="button"
              onClick={() => showPhoto(-1)}
              className="absolute left-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white sm:left-6"
              aria-label={t('product.prev')}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <div className="w-full max-w-3xl">
            <img
              src={currentItem.url}
              alt={currentItem.label || baseProduct.name}
              className="max-h-[70vh] w-full rounded-[28px] bg-[#F7F4EC] object-contain"
            />
            <p className="mt-4 text-center font-heading text-sm font-bold text-white">
              {currentItem.label}
            </p>
            <p className="text-center font-body text-xs text-white/70">
              {selectedImageIndex + 1}/{galleryItems.length}
            </p>
          </div>
          {galleryItems.length > 1 && (
            <button
              type="button"
              onClick={() => showPhoto(1)}
              className="absolute right-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white sm:right-6"
              aria-label={t('product.next')}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
