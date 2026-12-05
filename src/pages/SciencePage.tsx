import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Thermometer, Droplets, Info, Activity, ArrowRight } from 'lucide-react';
import { HeatDiagram } from '../components/HeatDiagram';
import { ScienceHeroTimeline } from '../components/ScienceHeroTimeline';
import { HumidityDiagram } from '../components/HumidityDiagram';
import { SeecAnimationPlayer } from '../components/SeecAnimationPlayer';
import { OptimizedImage } from '../components/OptimizedImage';
import { WaveDivider } from '../components/WaveDivider';
import { DEPLOYMENT_STORIES } from '../content/deployment-stories';
import { useLanguage } from '../context/LanguageContext';

const NAV = [
  { id: 'freshness', key: 'science.nav.freshness' },
  { id: 'environment', key: 'science.nav.environment' },
  { id: 'the-box', key: 'science.nav.box' },
  { id: 'science-how', key: 'science.nav.seec' },
  { id: 'lab', key: 'science.nav.lab' },
] as const;

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-cream';

const liftCard =
  'group relative overflow-hidden rounded-[24px] border border-ink/10 bg-white shadow-2xs lift-card';

const liftCardSand =
  'group relative overflow-hidden rounded-[24px] border border-ink/10 bg-sand shadow-2xs lift-card';

const buttonLeaf = `inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-leaf px-7 text-xs font-heading font-bold uppercase tracking-wider text-white shadow-sm transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(72,117,55,0.28)] ${focusRing}`;

const buttonQuiet = `inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-ink/15 bg-white px-7 text-xs font-heading font-bold uppercase tracking-wider text-ink shadow-2xs transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(37,26,16,0.12)] ${focusRing}`;

function ConvergeLine({ line }: { line: string }) {
  const parts = line.split(/\s*\+\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) {
    return (
      <p className="mt-3 font-heading text-lg font-black uppercase leading-tight tracking-wide text-chilli sm:text-2xl">
        {line}
      </p>
    );
  }
  return (
    <p className="mt-4 flex flex-col items-center justify-center gap-2 font-heading text-lg font-black uppercase leading-tight tracking-wide text-chilli sm:flex-row sm:gap-5 sm:text-2xl">
      <span>{parts[0]}</span>
      <span className="font-bold text-ink-40">+</span>
      <span>{parts[1]}</span>
    </p>
  );
}

function MarigoldBar() {
  return (
    <span
      aria-hidden="true"
      className="marigold-bar pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-marigold"
    />
  );
}

const settleEase = [0.22, 1, 0.36, 1] as const;

function useDiagramShown(ref: React.RefObject<HTMLElement | null>) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setShown(true);
        observer.disconnect();
      },
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return shown;
}

function Settle({
  tag = 'div',
  shown,
  delay = 0,
  shiftX = 0,
  shiftY = 0,
  className,
  children,
  fill,
  stroke,
  strokeWidth,
  strokeLinecap,
  markerEnd,
}: {
  tag?: 'div' | 'p' | 'g';
  shown: boolean;
  delay?: number;
  shiftX?: number;
  shiftY?: number;
  className?: string;
  children: React.ReactNode;
  fill?: string;
  stroke?: string;
  strokeWidth?: string | number;
  strokeLinecap?: 'butt' | 'round' | 'square' | 'inherit';
  markerEnd?: string;
}) {
  const hidden = { opacity: 0, x: shiftX, y: shiftY };
  const seated = { opacity: 1, x: 0, y: 0 };
  const motionProps = {
    initial: shown ? false : hidden,
    animate: shown ? seated : hidden,
    transition: { duration: shown ? 0.75 : 0, delay: shown ? delay : 0, ease: settleEase },
  };
  if (tag === 'g') {
    return (
      <motion.g className={className} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinecap={strokeLinecap} markerEnd={markerEnd} {...motionProps}>
        {children}
      </motion.g>
    );
  }
  if (tag === 'p') {
    return (
      <motion.p className={className} {...motionProps}>
        {children}
      </motion.p>
    );
  }
  return (
    <motion.div className={className} {...motionProps}>
      {children}
    </motion.div>
  );
}

function BrandStripe() {
  return (
    <div className="flex h-8 w-1 shrink-0 flex-col overflow-hidden rounded-full" aria-hidden="true">
      <span className="h-1/4 w-full bg-sky" />
      <span className="h-1/4 w-full bg-marigold" />
      <span className="h-1/4 w-full bg-chilli" />
      <span className="h-1/4 w-full bg-leaf" />
    </div>
  );
}

const CROP_KEYS = {
  Banana: 'science.crop.banana',
  Tomato: 'science.crop.tomato',
  Mango: 'science.crop.mango',
} as const;

type CropName = keyof typeof CROP_KEYS;

const CROP_PHOTOS: Record<CropName, { fresh: string; ambient: string }> = {
  Tomato: {
    fresh: '/assets/crops/tomato-fresh.webp',
    ambient: '/assets/crops/tomato-ambient.webp',
  },
  Mango: {
    fresh: '/assets/crops/mango-fresh.webp',
    ambient: '/assets/crops/mango-ambient.webp',
  },
  Banana: {
    fresh: '/assets/crops/banana-fresh.webp',
    ambient: '/assets/crops/banana-ambient.webp',
  },
};

type StorageSide = 'ambient' | 'box';

const CROP_DAYS: Partial<Record<CropName, Partial<Record<number, Partial<Record<StorageSide, string>>>>>> = {
  Tomato: {
    1: { ambient: '/assets/crops/tomato-day-1.webp', box: '/assets/crops/tomato-day-1.webp' },
    3: { ambient: '/assets/crops/tomato-ambient-day-3.webp', box: '/assets/crops/tomato-box-day-3.webp' },
    5: { ambient: '/assets/crops/tomato-ambient-day-5.webp', box: '/assets/crops/tomato-box-day-5.webp' },
    8: { ambient: '/assets/crops/tomato-ambient-day-8.webp', box: '/assets/crops/tomato-box-day-8.webp' },
  },
  Banana: {
    1: { ambient: '/assets/crops/banana-day-1.webp', box: '/assets/crops/banana-day-1.webp' },
    3: { ambient: '/assets/crops/banana-ambient-day-3.webp', box: '/assets/crops/banana-box-day-3.webp' },
    5: { ambient: '/assets/crops/banana-ambient-day-5.webp', box: '/assets/crops/banana-box-day-5.webp' },
    7: { ambient: '/assets/crops/banana-ambient-day-7.webp' },
    8: { ambient: '/assets/crops/banana-ambient-day-8.webp', box: '/assets/crops/banana-box-day-8.webp' },
  },
  Mango: {
    1: { ambient: '/assets/crops/mango-day-1.webp', box: '/assets/crops/mango-day-1.webp' },
    3: { ambient: '/assets/crops/mango-ambient-day-3.webp', box: '/assets/crops/mango-box-day-3.webp' },
    5: { ambient: '/assets/crops/mango-ambient-day-5.webp', box: '/assets/crops/mango-box-day-5.webp' },
    8: { ambient: '/assets/crops/mango-ambient-day-8.webp', box: '/assets/crops/mango-box-day-8.webp' },
  },
};

function daysFor(crop: CropName, side: StorageSide) {
  const frames = CROP_DAYS[crop];
  if (!frames) return [];
  return Object.keys(frames)
    .map(Number)
    .filter((day) => frames[day]?.[side])
    .sort((a, b) => a - b);
}

function CropPortrait({ crop, fresh, alt }: { crop: CropName; fresh: boolean; alt: string }) {
  return (
    <div className="flex h-56 w-56 items-center justify-center overflow-hidden rounded-full bg-black/10 shadow-lg sm:h-64 sm:w-64">
      <OptimizedImage
        src={CROP_PHOTOS[crop][fresh ? 'fresh' : 'ambient']}
        alt={alt}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export const SciencePage: React.FC = () => {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const diagramRef = useRef<HTMLElement>(null);
  const diagramInView = useDiagramShown(diagramRef);
  const diagramShown = Boolean(reduceMotion) || diagramInView;
  const [selectedCrop, setSelectedCrop] = useState<'Banana' | 'Tomato' | 'Mango'>('Tomato');
  const [isColdEasyView, setIsColdEasyView] = useState(false);
  const [cropDay, setCropDay] = useState(8);
  const [selectedLabCrop, setSelectedLabCrop] = useState<'Banana' | 'Tomato' | 'Mango'>('Tomato');
  const [activeSection, setActiveSection] = useState<string>(NAV[0].id);
  const fieldStory = DEPLOYMENT_STORIES.find((story) => story.stateId === 'bihar');

  const jump = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    const marker = 180;
    const update = () => {
      let current: string = NAV[0].id;
      for (const item of NAV) {
        const section = document.getElementById(item.id);
        if (section && section.getBoundingClientRect().top <= marker) current = item.id;
      }
      setActiveSection(current);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  useEffect(() => {
    const scroll = () => {
      const section = new URLSearchParams(window.location.search).get('section');
      if (section !== 'science-how') return;
      const el = document.getElementById('science-how');
      if (!el) return;
      requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    scroll();
    window.addEventListener('popstate', scroll);
    window.addEventListener('ce:navigate', scroll);
    return () => {
      window.removeEventListener('popstate', scroll);
      window.removeEventListener('ce:navigate', scroll);
    };
  }, []);

  const storageSide: StorageSide = isColdEasyView ? 'box' : 'ambient';
  const seriesDays = daysFor(selectedCrop, storageSide);
  const boardDay =
    seriesDays.find((day) => day === cropDay) ??
    seriesDays.reduce(
      (nearest, day) => (Math.abs(day - cropDay) < Math.abs(nearest - cropDay) ? day : nearest),
      seriesDays[0] ?? 1,
    );
  const seriesSrc = CROP_DAYS[selectedCrop]?.[boardDay]?.[storageSide];
  const dayLabel = t('sci.day_n', { day: boardDay });
  const freshLook = isColdEasyView || boardDay <= 2;
  const firmnessLabel = freshLook
    ? t('sci.holding')
    : boardDay >= 7
      ? t('sci.overripe')
      : t('sci.softening');
  const showMarketFigure = !isColdEasyView && boardDay === 8;

  return (
    <div className="w-full bg-cream text-ink">
      {/* =========================================================================
          1. HERO: compact dark band
          Copy on the left. Tomato photos roll in along the day timeline on the right.
          ========================================================================= */}
      <section className="relative w-full overflow-hidden border-b border-white/10 bg-[#14100B] py-10 text-[#EDE8DE] sm:py-14">
        <div className="relative z-10 mx-auto max-w-[1280px] px-4 sm:px-6">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-10">
            <div className="flex flex-col items-start text-left">
              <span className="mb-3 inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3 py-1 font-heading text-[10px] font-bold uppercase tracking-wider text-[#EDE8DE]/80">
                {t('science.badge')}
              </span>

              <h1 className="font-heading text-3xl font-black leading-[1.05] tracking-tight text-[#EDE8DE] sm:text-4xl lg:text-5xl">
                {t('science.title_before')}
                <span className="text-sky">{t('science.title_accent')}</span>
                {t('science.title_after')}
              </h1>

              <p className="mt-3 font-heading text-base font-bold text-[#EDE8DE]/90 sm:text-lg">
                {t('science.sub')}
              </p>

              <p className="mt-2 max-w-md font-body text-xs leading-relaxed text-[#EDE8DE]/70 sm:text-sm">
                {t('science.body')}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <a href="/products/coldeasy-box" className={buttonLeaf}>
                  {t('science.cta')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  onClick={() => jump('freshness')}
                  className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-[#EDE8DE]/30 px-6 font-heading text-xs font-bold uppercase tracking-wider text-[#EDE8DE] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  {t('science.more')}
                </button>
              </div>
            </div>

            <ScienceHeroTimeline />
          </div>
        </div>
      </section>
      <WaveDivider variant="soft" className="-mt-10 text-cream md:-mt-[72px]" />

      <nav
        aria-label={t('science.nav_label')}
        className="sticky top-[6.75rem] z-20 overflow-x-auto"
      >
        <div className="mx-auto flex max-w-[1200px] px-4 sm:px-6">
          <div className="flex w-max gap-1 rounded-full border border-ink/10 bg-sand p-1">
            {NAV.map((item) => {
              const selected = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => jump(item.id)}
                  className={`inline-flex min-h-11 cursor-pointer items-center whitespace-nowrap rounded-full px-4 text-xs font-heading font-bold uppercase tracking-wider transition-colors ${focusRing} ${
                    selected ? 'bg-leaf text-white' : 'text-ink hover:bg-white'
                  }`}
                >
                  {t(item.key)}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Science of freshness intro. The 1.3 billion tonne figure is FAO (2011) only. */}
      <section id="science-intro" className="w-full bg-cream py-16 sm:py-24 border-b border-ink/10">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 text-center">
          <div className="flex items-center justify-center gap-3 mb-6">
            <span className="h-px bg-ink/15 flex-1 max-w-[80px]" />
            <h2 className="font-heading font-black text-2xl sm:text-3xl md:text-4xl uppercase tracking-wider text-ink">
              {t('science.intro_title')}
            </h2>
            <span className="h-px bg-ink/15 flex-1 max-w-[80px]" />
          </div>

          <div className="space-y-6 text-sm sm:text-base text-ink-80 font-body leading-relaxed max-w-3xl mx-auto text-left sm:text-center">
            <p>{t('science.intro_fao')}</p>
            <p className="text-xs text-ink-60">
              <a
                href="https://www.fao.org/4/mb060e/mb060e00.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-leaf"
              >
                {t('science.intro_fao_source')}
              </a>
            </p>
            <p>
              {t('science.intro_1')}
            </p>
            <p>
              {t('science.intro_2')}
            </p>
          </div>
        </div>
      </section>

      {/* Crop freshness board. Layout follows the client dashboard; copy stays in the locale files. */}
      <section id="freshness" className="relative w-full scroll-mt-44 bg-cream py-16 sm:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-heading text-sm font-bold uppercase tracking-[0.16em] text-leaf">
                {t('sci.fresh_kicker')}
              </h2>
              <p className="mt-1 max-w-sm font-body text-sm text-[#5E554E]">
                {isColdEasyView ? t('sci.fresh_box_sub') : t('sci.fresh_ambient_sub')}
              </p>
            </div>
            <div
              className="inline-flex w-fit flex-nowrap items-center gap-1 rounded-full bg-[#E6E0D4] p-1"
              role="group"
              aria-label={t('sci.fresh_kicker')}
            >
              {(['Banana', 'Tomato', 'Mango'] as const).map((crop) => (
                <button
                  key={crop}
                  type="button"
                  onClick={() => setSelectedCrop(crop)}
                  aria-pressed={selectedCrop === crop}
                  className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-3 font-heading text-[11px] font-bold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf ${
                    selectedCrop === crop ? 'bg-[#F7F4EC] text-[#251A10] shadow-sm' : 'text-[#5E554E] hover:text-[#251A10]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      crop === 'Banana' ? 'bg-marigold' : crop === 'Tomato' ? 'bg-chilli' : 'bg-[#E07A1F]'
                    }`}
                    aria-hidden="true"
                  />
                  {t(CROP_KEYS[crop])}
                </button>
              ))}
            </div>
          </div>

          <div className="crop-board overflow-hidden rounded-[28px] p-5 text-white sm:p-7 lg:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="font-heading text-4xl font-black tracking-tight sm:text-5xl">
                  {t(CROP_KEYS[selectedCrop])}
                </h3>
                <p className="mt-1 font-body text-base text-white/80">
                  {isColdEasyView ? t('sci.in_box') : t('sci.ambient_storage')}
                </p>
                <span className="mt-4 inline-flex rounded-full bg-black/40 px-3 py-1 font-heading text-[11px] font-bold uppercase tracking-wider text-white">
                  {dayLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsColdEasyView((current) => !current)}
                className="w-full shrink-0 cursor-pointer rounded-full bg-leaf px-5 py-3 text-center font-heading text-xs font-bold uppercase tracking-wider text-white shadow-[0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-white/20 transition hover:bg-leaf/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:mt-1 sm:w-auto sm:whitespace-nowrap"
              >
                {isColdEasyView
                  ? t('sci.view_ambient', { crop: t(CROP_KEYS[selectedCrop]) })
                  : t('sci.view_box', { crop: t(CROP_KEYS[selectedCrop]) })}
              </button>
            </div>

            <div className="mt-6 grid items-center gap-6 lg:grid-cols-12 lg:gap-8">
              <div className="lg:col-span-7">

                <div className="relative mx-auto mt-2 h-72 w-full max-w-lg sm:h-80">
                  <div
                    className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30 sm:h-64 sm:w-64"
                    aria-hidden="true"
                  />
                  {seriesSrc ? (
                    <div className="absolute left-1/2 top-1/2 flex h-44 w-44 -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full sm:h-52 sm:w-52">
                      <OptimizedImage
                        src={seriesSrc}
                        alt={`${t(isColdEasyView ? 'sci.in_box' : 'sci.ambient_storage')}, ${dayLabel}`}
                        className={`h-full w-full ${selectedCrop === 'Tomato' ? 'object-cover' : 'object-contain'}`}
                      />
                    </div>
                  ) : (
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                      <CropPortrait
                        crop={selectedCrop}
                        fresh={isColdEasyView}
                        alt={t(isColdEasyView ? 'sci.photo_fresh' : 'sci.photo_ambient', {
                          crop: t(CROP_KEYS[selectedCrop]),
                        })}
                      />
                    </div>
                  )}
                  <span className="absolute left-0 top-1/2 hidden max-w-[9.5rem] -translate-y-1/2 rounded-lg bg-black/55 px-2.5 py-1.5 text-left font-heading text-[11px] font-semibold leading-tight sm:block">
                    {freshLook ? t('sci.index_high') : t('sci.index_low')}
                  </span>
                  <span className="absolute right-0 top-[18%] hidden max-w-[8.5rem] rounded-lg bg-black/55 px-2.5 py-1.5 text-left font-heading text-[11px] font-semibold leading-tight sm:block">
                    {freshLook ? t('sci.firm_high') : t('sci.firm_low')}
                  </span>
                  <span className="absolute bottom-[14%] right-0 hidden max-w-[8.5rem] rounded-lg bg-black/55 px-2.5 py-1.5 text-left font-heading text-[11px] font-semibold leading-tight sm:block">
                    {freshLook ? t('sci.gloss_note') : t('sci.spoil_note')}
                  </span>
                </div>

                <div className="mt-1 flex flex-wrap gap-2 sm:hidden">
                  <span className="rounded-lg bg-black/45 px-2.5 py-1 font-heading text-[11px] font-semibold">
                    {freshLook ? t('sci.index_high') : t('sci.index_low')}
                  </span>
                  <span className="rounded-lg bg-black/45 px-2.5 py-1 font-heading text-[11px] font-semibold">
                    {freshLook ? t('sci.firm_high') : t('sci.firm_low')}
                  </span>
                  <span className="rounded-lg bg-black/45 px-2.5 py-1 font-heading text-[11px] font-semibold">
                    {freshLook ? t('sci.gloss_note') : t('sci.spoil_note')}
                  </span>
                </div>

                <p className="mt-4 font-body text-sm text-white/90">
                  <span
                    className={`mr-2 inline-block h-2 w-2 rounded-full ${isColdEasyView ? 'bg-sky' : 'bg-chilli'}`}
                    aria-hidden="true"
                  />
                  {isColdEasyView ? t('sci.box_cool') : t('sci.room_heat')}
                  {isColdEasyView && (
                    <span className="mt-1 block pl-4 text-white/70">{t('sci.zero_power')}</span>
                  )}
                </p>
              </div>

              <div className="flex flex-col gap-3 lg:col-span-5">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F4EC] px-4 py-3 text-[#251A10]">
                  <div>
                    <span className="block font-heading text-[10px] font-bold uppercase tracking-wider text-[#7A7268]">
                      {t('sci.freshness')}
                    </span>
                    <span className="mt-1 block max-w-[9rem] font-body text-[11px] leading-snug text-[#8A8176]">
                      {t('sci.days_watch')}
                    </span>
                  </div>
                  <div className="text-right font-heading leading-none">
                    <span className="text-4xl font-semibold">{boardDay}</span>
                    <span className="ml-1 text-xl font-semibold">{t('sci.days')}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F4EC] px-4 py-3 text-[#251A10]">
                  <div>
                    <span className="block font-heading text-[10px] font-bold uppercase tracking-wider text-[#7A7268]">
                      {t('sci.marketability')}
                    </span>
                    <span className="mt-1 block max-w-[10rem] font-body text-[11px] leading-snug text-[#8A8176]">
                      {t('sci.saleable')}
                    </span>
                  </div>
                  <div className="flex flex-col items-center">
                    <span
                      className="grid h-11 w-11 place-items-center rounded-full"
                      style={{
                        background: showMarketFigure
                          ? 'conic-gradient(#EC2727 0 13%, #E4DDD2 13% 100%)'
                          : '#E4DDD2',
                      }}
                      aria-hidden="true"
                    >
                      <span className="h-8 w-8 rounded-full bg-[#F7F4EC]" />
                    </span>
                    <span className={`mt-1 font-heading text-xs font-bold ${showMarketFigure ? 'text-chilli' : 'text-[#8A8176]'}`}>
                      {showMarketFigure ? t('sci.ambient_market') : t('sci.data')}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-[#F7F4EC] px-4 py-3 text-[#251A10]">
                    <span className="block font-heading text-[10px] font-bold uppercase tracking-wider text-[#7A7268]">
                      {t('sci.weight')}
                    </span>
                    <span className="mt-2 block font-heading text-lg leading-none text-[#C4BBB0]" aria-hidden="true">—</span>
                    <span className="mt-1 block font-body text-[11px] text-[#8A8176]">{t('sci.data')}</span>
                  </div>
                  <div className="rounded-2xl bg-[#F7F4EC] px-4 py-3 text-[#251A10]">
                    <span className="block font-heading text-[10px] font-bold uppercase tracking-wider text-[#7A7268]">
                      {t('sci.ph')}
                    </span>
                    <span className="mt-2 block font-heading text-lg leading-none text-[#C4BBB0]" aria-hidden="true">—</span>
                    <span className="mt-1 block font-body text-[11px] text-[#8A8176]">{t('sci.data')}</span>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F7F4EC] px-4 py-3 text-[#251A10]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-heading text-[10px] font-bold uppercase tracking-wider text-[#7A7268]">
                      {t('sci.firmness')}
                    </span>
                    <span className={`font-heading text-sm font-semibold ${freshLook ? 'text-leaf' : boardDay >= 7 ? 'text-chilli' : 'text-[#C47A12]'}`}>
                      {firmnessLabel}
                    </span>
                  </div>
                  <div className="relative mt-3 h-7">
                    <div className="pointer-events-none absolute inset-x-2 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-leaf via-marigold to-chilli" />
                    {seriesDays.length > 1 && (
                      <input
                        type="range"
                        className="firmness-range absolute inset-0"
                        min={0}
                        max={seriesDays.length - 1}
                        step={1}
                        value={Math.max(0, seriesDays.indexOf(boardDay))}
                        aria-label={t('sci.drag_days')}
                        aria-valuetext={dayLabel}
                        onChange={(event) => setCropDay(seriesDays[Number(event.target.value)])}
                      />
                    )}
                  </div>
                  <div className="mt-2 flex justify-between font-body text-[10px] text-[#8A8176]">
                    <span>{t('sci.firm')}</span>
                    <span>{t('sci.softening')}</span>
                    <span>{t('sci.overripe')}</span>
                  </div>
                  <div className="mt-2 flex justify-between px-2">
                    {seriesDays.map((day) => (
                      <span
                        key={day}
                        className={`font-heading text-[10px] font-bold ${
                          day === boardDay ? 'text-ink' : 'text-[#8A8176]'
                        }`}
                      >
                        {t('sci.day_n', { day })}
                      </span>
                    ))}
                  </div>
                  <p className="mt-3 font-body text-[11px] leading-relaxed text-[#8A8176]">
                    {t('sci.figures_note')}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="mt-5 max-w-md font-body text-xs text-[#8A8176]">{t('sci.photo_credit')}</p>
        </div>
        <WaveDivider
          variant="layered"
          className="pointer-events-none absolute inset-x-0 bottom-0 text-leaf opacity-[0.06]"
        />
      </section>

      {/* =========================================================================
          4. "WHAT HAPPENS WHEN PRODUCE LOSES THE RIGHT ENVIRONMENT?"
          Two pathways:
          - High temperature -> faster respiration, ripening, deterioration
          - Low humidity -> moisture loss, weight loss, wilting
          Converging on: "LOWER QUALITY + SHORTER SELLING WINDOW"
          Then: Farmers and Vendors & Retailers cards
          Ending with: "THE NEED FOR BETTER POST-HARVEST INFRASTRUCTURE"
          ========================================================================= */}
      <section id="environment" className="w-full scroll-mt-44 border-b border-ink/10 bg-white py-16 sm:py-24">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-heading font-bold uppercase tracking-wider text-chilli">
              {t('sci.lose_kicker')}
            </span>
            <h2 className="font-heading font-black text-2xl sm:text-3xl md:text-4xl uppercase tracking-wider text-ink mt-1">
              {t('sci.lose_title')}
            </h2>
            <p className="text-xs sm:text-sm text-ink-60 font-body mt-2">
              {t('sci.lose_sub')}
            </p>
          </div>

          <div className="mx-auto grid max-w-[1160px] grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <HeatDiagram />
            <HumidityDiagram />
          </div>

          {/* Both diagrams meet on the same two outcomes. */}
          <div className="mx-auto my-10 max-w-4xl overflow-hidden rounded-[24px] border border-ink/10 bg-sand text-center">
            <div className="h-[3px] bg-chilli" aria-hidden="true" />
            <div className="px-6 py-7 sm:px-10">
              <p className="font-heading text-[11px] font-bold uppercase tracking-[0.18em] text-ink-60">
                {t('sci.converge')}
              </p>
              <ConvergeLine line={t('sci.converge_line')} />
            </div>
          </div>

          {/* Farmers and Vendors & Retailers Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto mt-6">
            <div className={`${liftCard} p-6 sm:p-7`}>
              <MarigoldBar />
              <span className="text-xs font-heading font-extrabold uppercase tracking-wider text-leaf">
                {t('sci.farm_kicker')}
              </span>
              <h4 className="font-heading font-black text-lg uppercase tracking-wider text-ink mt-1 mb-2">
                {t('sci.farmers')}
              </h4>
              <p className="text-xs sm:text-sm text-ink-60 font-body leading-relaxed">
                {t('sci.farm_body')}
              </p>
            </div>

            <div className={`${liftCard} p-6 sm:p-7`}>
              <MarigoldBar />
              <span className="text-xs font-heading font-extrabold uppercase tracking-wider text-marigold">
                {t('sci.vendor_kicker')}
              </span>
              <h4 className="font-heading font-black text-lg uppercase tracking-wider text-ink mt-1 mb-2">
                {t('sci.vendors')}
              </h4>
              <p className="text-xs sm:text-sm text-ink-60 font-body leading-relaxed">
                {t('sci.vendor_body')}
              </p>
            </div>
          </div>

          {/* Ending Headline */}
          <div className="mt-12 text-center">
            <span className="inline-block font-heading font-black text-xs sm:text-sm uppercase tracking-widest text-leaf bg-leaf-light px-5 py-2.5 rounded-full border border-leaf/25 shadow-2xs">
              {t('sci.need')}
            </span>
          </div>
        </div>
      </section>

      {/* =========================================================================
          5. SOLUTION REVEAL, CENTERED
          Centered:
          "So, How Can We Create a Better Post-Harvest Environment?"
          "ColdEasy Box: Reimagining Post-Harvest Cooling"
          The two paragraphs from the brief, with "ColdEasy takes a different approach."
          and "SEEC" emphasized.
          ========================================================================= */}
      <section id="the-box" className="w-full scroll-mt-44 border-b border-ink/10 bg-[#FAF7F0] py-16 sm:py-24">
        <div className="max-w-[900px] mx-auto px-4 sm:px-6 text-center">
          <p className="font-heading font-bold text-xs sm:text-sm uppercase tracking-wider text-ink-60 mb-2">
            {t('sci.ask')}
          </p>

          <h2 className="font-heading font-black text-2xl sm:text-4xl lg:text-5xl uppercase tracking-wider text-ink mb-8 leading-tight">
            {t('sci.box_title')}
          </h2>

          <div className="space-y-6 text-sm sm:text-base text-ink-80 font-body leading-relaxed max-w-2xl mx-auto">
            <p>
              {t('sci.box_p1')}
            </p>
            <p className="text-base sm:text-lg">
              <strong className="text-leaf font-heading font-bold">{t('sci.box_lead')}</strong>{' '}
              {t('sci.box_p2')}
            </p>
          </div>

          <figure ref={diagramRef} className="mx-auto mt-12 max-w-4xl overflow-hidden rounded-[28px] border border-ink/10 bg-[#f3ecdf] shadow-xs">
            <div className="@container relative">
              <OptimizedImage
                src="/assets/science/box-diagram.webp"
                width={912}
                height={657}
                alt={t('sci.box_diagram_alt')}
                className="block h-auto w-full"
                loading="lazy"
              />
              <svg
                viewBox="0 0 912 657"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <defs>
                  <marker id="pad-arrow-red" viewBox="0 0 10 10" markerWidth="4.2" markerHeight="4.2" refX="8.5" refY="5" orient="auto">
                    <path d="M0 0.6 L9.2 5 L0 9.4 Z" fill="#EC2727" />
                  </marker>
                  <marker id="pad-arrow-blue" viewBox="0 0 10 10" markerWidth="4.2" markerHeight="4.2" refX="8.5" refY="5" orient="auto">
                    <path d="M0 0.6 L9.2 5 L0 9.4 Z" fill="#249CC4" />
                  </marker>
                </defs>
                <Settle
                  tag="g"
                  shown={diagramShown}
                  shiftX={-18}
                  fill="none"
                  stroke="#251A10"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                >
                  <path d="M300 74 H334" />
                  <circle cx="334" cy="74" r="2.6" fill="#251A10" stroke="none" />
                  <path d="M280 310 H328" />
                  <circle cx="328" cy="310" r="2.6" fill="#251A10" stroke="none" />
                </Settle>
                <Settle
                  tag="g"
                  shown={diagramShown}
                  delay={0.08}
                  shiftX={18}
                  fill="none"
                  stroke="#251A10"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                >
                  <path d="M757 205 H697" />
                  <circle cx="697" cy="205" r="2.6" fill="#251A10" stroke="none" />
                  <path d="M736 467 H705" />
                  <circle cx="705" cy="467" r="2.6" fill="#251A10" stroke="none" />
                </Settle>
                <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <Settle tag="g" shown={diagramShown} delay={0.16} shiftY={22} stroke="#3a2414" strokeWidth="5">
                    <path d="M492 242 V158" />
                    <path d="M519 250 V148" />
                    <path d="M546 242 V158" />
                  </Settle>
                  <Settle tag="g" shown={diagramShown} delay={0.12} shiftX={-22} stroke="#EC2727" strokeWidth="3.2" markerEnd="url(#pad-arrow-red)">
                    <path d="M258 188 H330" />
                    <path d="M258 222 H330" />
                  </Settle>
                  <Settle tag="g" shown={diagramShown} delay={0.18} shiftX={22} stroke="#EC2727" strokeWidth="3.2" markerEnd="url(#pad-arrow-red)">
                    <path d="M746 188 H712" />
                    <path d="M746 222 H712" />
                  </Settle>
                  <Settle tag="g" shown={diagramShown} delay={0.22} shiftY={22} stroke="#249CC4" strokeWidth="3.2" markerEnd="url(#pad-arrow-blue)">
                    <path d="M492 242 V158" />
                    <path d="M519 250 V148" />
                    <path d="M546 242 V158" />
                  </Settle>
                </g>
              </svg>

              <div className="pointer-events-none absolute inset-0 text-left text-[#251A10]">
                <Settle shown={diagramShown} shiftX={-16} className="absolute left-[2%] top-[1.5%] w-[30%]">
                  <p className="font-heading text-[2.15cqw] font-bold leading-tight">{t('sci.diagram.lid_title')}</p>
                  <p className="mt-[0.35cqw] font-body text-[1.7cqw] leading-snug text-[#5e554e]">{t('sci.diagram.lid_body')}</p>
                </Settle>
                <Settle shown={diagramShown} delay={0.1} shiftX={-16} className="absolute left-[2%] top-[40%] w-[28%]">
                  <p className="font-heading text-[2.15cqw] font-bold leading-tight">{t('sci.diagram.housing_title')}</p>
                  <p className="mt-[0.35cqw] font-body text-[1.7cqw] leading-snug text-[#5e554e]">{t('sci.diagram.housing_body')}</p>
                </Settle>
                <Settle shown={diagramShown} delay={0.12} shiftX={16} className="absolute left-[83%] top-[11%] w-[15.5%] border border-[#251A10] bg-[#f7f3ea]/95 px-[0.8cqw] py-[0.7cqw]">
                  <p className="font-heading text-[1.85cqw] font-bold leading-tight">{t('sci.diagram.core_title')}</p>
                  <p className="mt-[0.35cqw] font-body text-[1.5cqw] leading-snug text-[#5e554e]">{t('sci.diagram.core_body')}</p>
                </Settle>
                <Settle shown={diagramShown} delay={0.2} shiftX={16} className="absolute left-[81%] top-[61%] w-[17%]">
                  <p className="font-heading text-[2.15cqw] font-bold leading-tight">{t('sci.diagram.tray_title')}</p>
                  <p className="mt-[0.35cqw] font-body text-[1.7cqw] leading-snug text-[#5e554e]">{t('sci.diagram.tray_body')}</p>
                </Settle>
                <Settle
                  tag="p"
                  shown={diagramShown}
                  delay={0.28}
                  shiftY={10}
                  className="absolute bottom-[2.2%] left-[6%] right-[6%] text-center font-body text-[1.75cqw] leading-snug text-[#5e554e]"
                >
                  {t('sci.diagram.footer')}
                </Settle>
              </div>
            </div>
          </figure>
        </div>
      </section>

      {/* =========================================================================
          6. SEEC TECHNOLOGY
          - Left stacked words:
              Structurally
              Enhanced
              Evaporative
              Cooling
          - Right blocks:
              What is SEEC / How it works / What it achieves / What is it best for?
          - Asterisked note for 10-15°C, 2x, 80% pending verified testing
          - SEEC Technical Blueprint SVG with animated airflow:
              Water tank at BASE, 2 SEEC pads standing in it absorbing upward,
              warm dry air entering through pads, cooling by evaporation,
              leaves through roof vents with ethylene, no fan
          - Closing statement:
              WATER + AIR + ENGINEERING → PASSIVE COOLING
              The physics is simple. The engineering makes it practical.
          ========================================================================= */}
      <section id="science-how" className="w-full scroll-mt-44 border-b border-ink/10 bg-white py-16 sm:py-24">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="text-xs font-heading font-bold uppercase tracking-wider text-sky">
              {t('sci.seec_kicker')}
            </span>
            <h2 className="font-heading font-black text-2xl sm:text-4xl uppercase tracking-wider text-ink mt-1">
              {t('sci.seec_title')}
            </h2>
            <p className="text-xs sm:text-sm text-ink-60 font-body mt-2">
              {t('sci.seec_sub')}
            </p>
          </div>

          {/* Left: Huge Stacked Words | Right: Blocks */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start mb-16">
            {/* Left: Huge Stacked Words */}
            <div className="lg:col-span-5 font-heading font-black text-4xl sm:text-5xl lg:text-6xl leading-[1.05] tracking-tight uppercase flex flex-col select-none py-2">
              <span className="text-ink">{t('sci.w_struct')}</span>
              <span className="text-sky">{t('sci.w_enhanced')}</span>
              <span className="text-ink">{t('sci.w_evap')}</span>
              <span className="text-leaf">{t('sci.w_cool')}</span>
            </div>

            {/* Right: What is SEEC / How it works / What it achieves / What is it best for? */}
            <div className="lg:col-span-7 space-y-4">
              <div className={`${liftCardSand} p-5 sm:p-6`}>
                <MarigoldBar />
                <h4 className="font-heading font-extrabold text-sm uppercase tracking-wider text-ink mb-1">
                  {t('sci.what')}
                </h4>
                <p className="text-xs sm:text-sm text-ink-70 font-body leading-relaxed">
                  {t('sci.what_body')}
                </p>
              </div>

              <div className={`${liftCardSand} p-5 sm:p-6`}>
                <MarigoldBar />
                <h4 className="font-heading font-extrabold text-sm uppercase tracking-wider text-ink mb-1">
                  {t('sci.how')}
                </h4>
                <p className="text-xs sm:text-sm text-ink-70 font-body leading-relaxed">
                  {t('sci.how_body')}
                </p>
              </div>

              <div className={`${liftCardSand} p-5 sm:p-6`}>
                <MarigoldBar />
                <h4 className="font-heading font-extrabold text-sm uppercase tracking-wider text-ink mb-1">
                  {t('sci.achieve')}
                </h4>
                <p className="text-xs sm:text-sm text-ink-70 font-body leading-relaxed">
                  {t('sci.achieve_body')}
                </p>
              </div>

              <div className={`${liftCardSand} p-5 sm:p-6`}>
                <MarigoldBar />
                <h4 className="font-heading font-extrabold text-sm uppercase tracking-wider text-ink mb-1">
                  {t('sci.best')}
                </h4>
                <p className="text-xs sm:text-sm text-ink-70 font-body leading-relaxed">
                  {t('sci.best_body')}
                </p>
              </div>

              {/* Asterisked Note per brief with subtle attention pulse on thermal & humidity indicators */}
              <div className="relative p-4 rounded-xl bg-sand/80 border border-ink/10 text-[11px] text-ink-60 font-body italic flex items-start gap-2.5">
                <span
                  className="pointer-events-none absolute inset-0 rounded-xl border border-leaf/35 animate-science-pulse"
                  aria-hidden="true"
                />
                <Info className="w-4 h-4 text-leaf shrink-0 mt-0.5" />
                <span>{t('sci.note')}</span>
              </div>
            </div>
          </div>

          {/* SEEC TECHNICAL BLUEPRINT WITH ANIMATED AIRFLOW ARROWS */}
          <div className="bg-[#FAF7F0] rounded-[32px] p-6 sm:p-10 border border-ink/10 shadow-sm">
            <div className="text-center mb-8">
              <span className="text-xs font-heading font-bold uppercase tracking-wider text-leaf">
                {t('sci.blue')}
              </span>
              <h3 className="font-heading font-black text-xl sm:text-2xl uppercase tracking-wider text-ink mt-1">
                {t('sci.cycle')}
              </h3>
              <p className="text-xs text-ink-60 font-body max-w-xl mx-auto mt-1">
                {t('sci.cycle_sub')}
              </p>
            </div>

            {/* Interactive SEEC Thermodynamic Airflow Video Player */}
            <div className="w-full max-w-4xl mx-auto">
              <SeecAnimationPlayer />
            </div>

            {/* Closing Statement */}
            <div className="mt-12 text-center max-w-xl mx-auto space-y-2">
              <p className="font-heading font-black text-xl sm:text-2xl uppercase tracking-wider text-leaf">
                {t('sci.formula')}
              </p>
              <p className="text-xs sm:text-sm text-ink-60 font-body">
                {t('sci.simple')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          7. LAB TESTING
          3 Crop Tabs: Banana | Tomato | Mango
          Empty chart placeholders ("{t('sci.data')}") per brief
          ========================================================================= */}
      <section id="lab" className="w-full scroll-mt-44 bg-sand py-16 sm:py-24">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 text-center">
          <span className="text-xs font-heading font-bold uppercase tracking-wider text-leaf">
            {t('sci.lab_kicker')}
          </span>
          <h2 className="font-heading font-black text-2xl sm:text-3xl uppercase tracking-wider text-ink mt-1 mb-2">
            {t('sci.lab_title')}
          </h2>
          <p className="text-xs sm:text-sm text-ink-60 font-body mb-8">
            {t('sci.lab_sub')}
          </p>

          {/* 3 Crop Tabs */}
          <div className="inline-flex items-center p-1.5 rounded-full bg-white border border-ink/10 shadow-2xs mb-10">
            {(['Banana', 'Tomato', 'Mango'] as const).map((crop) => (
              <button
                key={crop}
                type="button"
                onClick={() => setSelectedLabCrop(crop)}
                className={`px-6 py-2 rounded-full text-xs font-heading font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  selectedLabCrop === crop
                    ? 'bg-leaf text-white shadow-xs'
                    : 'text-ink-60 hover:text-ink'
                }`}
              >
                {t(CROP_KEYS[crop])}
              </button>
            ))}
          </div>

          {/* Lab curves stay empty until the client supplies them. */}
          <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 md:grid-cols-3">
            <div className={`${liftCard} flex min-h-[220px] flex-col justify-between p-6 text-center`}>
              <MarigoldBar />
              <div>
                <div className="mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-chilli-light text-chilli">
                  <Thermometer className="h-4 w-4" />
                </div>
                <span className="block text-[11px] font-heading font-bold uppercase tracking-wider text-ink-60">
                  {t('sci.temp_profile', { crop: t(CROP_KEYS[selectedLabCrop]) })}
                </span>
                <p className="mt-1 font-body text-xs text-ink-40">{t('sci.temp_note')}</p>
              </div>
              <div className="my-4 flex h-28 flex-col items-center justify-center rounded-xl border border-dashed border-ink/20 bg-sand/60 p-3 text-center">
                <span className="font-heading text-xs font-bold uppercase tracking-wider text-ink-60">
                  {t('sci.data')}
                </span>
              </div>
              <div className="text-left font-body text-[10px] text-ink-40">{t('sci.pending')}</div>
            </div>

            <div className={`${liftCard} flex min-h-[220px] flex-col justify-between p-6 text-center`}>
              <MarigoldBar />
              <div>
                <div className="mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-sky-light text-sky">
                  <Droplets className="h-4 w-4" />
                </div>
                <span className="block text-[11px] font-heading font-bold uppercase tracking-wider text-ink-60">
                  {t('sci.rh_profile', { crop: t(CROP_KEYS[selectedLabCrop]) })}
                </span>
                <p className="mt-1 font-body text-xs text-ink-40">{t('sci.rh_note')}</p>
              </div>
              <div className="my-4 flex h-28 flex-col items-center justify-center rounded-xl border border-dashed border-ink/20 bg-sand/60 p-3 text-center">
                <span className="font-heading text-xs font-bold uppercase tracking-wider text-ink-60">
                  {t('sci.data')}
                </span>
              </div>
              <div className="text-left font-body text-[10px] text-ink-40">{t('sci.pending')}</div>
            </div>

            <div className={`${liftCard} flex min-h-[220px] flex-col justify-between p-6 text-center`}>
              <MarigoldBar />
              <div>
                <div className="mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-leaf-light text-leaf">
                  <Activity className="h-4 w-4" />
                </div>
                <span className="block text-[11px] font-heading font-bold uppercase tracking-wider text-ink-60">
                  {t('sci.firm_profile', { crop: t(CROP_KEYS[selectedLabCrop]) })}
                </span>
                <p className="mt-1 font-body text-xs text-ink-40">{t('sci.firm_note')}</p>
              </div>
              <div className="my-4 flex h-28 flex-col items-center justify-center rounded-xl border border-dashed border-ink/20 bg-sand/60 p-3 text-center">
                <span className="font-heading text-xs font-bold uppercase tracking-wider text-ink-60">
                  {t('sci.data')}
                </span>
              </div>
              <div className="text-left font-body text-[10px] text-ink-40">{t('sci.pending')}</div>
            </div>
          </div>
        </div>
      </section>

      <section className="w-full bg-sand pb-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="rounded-[28px] bg-studio-deep px-6 py-8 sm:px-8">
            <div className="flex items-start gap-3">
              <BrandStripe />
              <div>
                <h2 className="font-heading text-2xl font-black uppercase tracking-wider text-ink sm:text-3xl">
                  {t('sci.box_title')}
                </h2>
                <p className="mt-3 max-w-xl font-body text-xs text-ink-60 sm:text-sm">{t('science.sub')}</p>
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href="/products/coldeasy-box" className={`${buttonLeaf} w-full sm:w-auto`}>
                {t('science.cta')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              {fieldStory ? (
                <a
                  href={`/deployment-story/${fieldStory.slug}`}
                  className={`${buttonQuiet} w-full sm:w-auto`}
                >
                  {t('impact.read')}
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
