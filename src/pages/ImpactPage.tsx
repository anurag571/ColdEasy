import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { PhotoHero } from '../components/PhotoHero';
import { SectionHeading } from '../components/SectionHeading';
import { IMPACT_METRICS, TESTIMONIAL_STORIES, testimonialHref } from '../data/mock';
import { DEPLOYMENT_STORIES } from '../content/deployment-stories';
import deploymentsFile from '../content/deployments.json';
import { Leaf, TrendingUp, Users, ShieldCheck, BookOpen, ArrowRight, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-cream';

const liftCard =
  'group relative overflow-hidden rounded-[24px] border border-ink/10 bg-white shadow-2xs lift-card';

const liftCardSand =
  'group relative overflow-hidden rounded-[24px] border border-ink/10 bg-sand shadow-2xs lift-card';

const buttonLeaf = `inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-leaf px-7 text-xs font-heading font-bold uppercase tracking-wider text-white shadow-sm transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(72,117,55,0.28)] ${focusRing}`;

const buttonQuiet = `inline-flex min-h-12 items-center justify-center rounded-full border border-ink/15 bg-white px-7 text-xs font-heading font-bold uppercase tracking-wider text-ink shadow-2xs transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(37,26,16,0.12)] ${focusRing}`;

const easeOut = [0.22, 1, 0.36, 1] as const;

function MarigoldBar() {
  return (
    <span
      aria-hidden="true"
      className="marigold-bar pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-marigold"
    />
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

function RevealImage({
  src,
  alt,
  className,
  width,
  height,
}: {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className="overflow-hidden"
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.7, ease: easeOut }}
    >
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        className={`transition-transform duration-700 ease-out group-hover:scale-[1.04] ${className ?? ''}`}
      />
    </motion.div>
  );
}

type DeploymentPhoto = {
  src: string;
  full?: string;
  width?: number;
  height?: number;
  fullWidth?: number;
  fullHeight?: number;
  place: string;
  date: string;
  alt: string;
  consent: string;
  todo?: string;
};

const deploymentStates = [...deploymentsFile.states].sort((a, b) => a.name.localeCompare(b.name));

function publishedPhotos(photos: DeploymentPhoto[]) {
  return photos.filter((photo) => photo.place && photo.date && photo.consent);
}

function photoWhen(photo: DeploymentPhoto) {
  const match = /^(\d{4})-(\d{2})$/.exec(photo.date);
  const month = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)).toLocaleDateString('en-GB', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '';
  if (photo.place && month) return `${photo.place} · ${month}`;
  return photo.place || month;
}

function StatePhotoGallery({ stateId, photos }: { stateId: string; photos: DeploymentPhoto[] }) {
  const { t } = useLanguage();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const [index, setIndex] = useState<number | null>(null);
  const photo = index === null ? null : photos[index];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (index !== null && dialog && !dialog.open) dialog.showModal();
  }, [index]);

  if (photos.length === 0) return null;

  const close = () => dialogRef.current?.close();

  return (
    <>
      <div className="mt-2 flex gap-2 overflow-x-auto">
        {photos.map((item, itemIndex) => (
          <button
            key={item.src}
            type="button"
            className={`h-24 w-24 shrink-0 overflow-hidden rounded-xl ${focusRing}`}
            onClick={(event) => {
              openerRef.current = event.currentTarget;
              setIndex(itemIndex);
            }}
          >
            <img
              src={item.src}
              alt={item.alt}
              width={item.width}
              height={item.height}
              loading="lazy"
              decoding="async"
              className="h-24 w-24 object-cover"
            />
          </button>
        ))}
      </div>
      <dialog
        ref={dialogRef}
        aria-labelledby={`deployment-photo-${stateId}`}
        className="m-auto w-[min(960px,calc(100%-2rem))] max-h-[90vh] overflow-y-auto rounded-[24px] border border-ink/10 bg-cream p-4 text-ink backdrop:bg-ink/70"
        onClose={() => {
          setIndex(null);
          openerRef.current?.focus();
        }}
      >
        {photo && (
          <>
            <img
              src={photo.full || photo.src}
              alt={photo.alt}
              width={photo.fullWidth || photo.width}
              height={photo.fullHeight || photo.height}
              decoding="async"
              className="mx-auto max-h-[70vh] w-full object-contain"
            />
            <p id={`deployment-photo-${stateId}`} className="mt-3 font-body text-sm leading-relaxed text-ink">
              {photo.alt}
            </p>
            {photoWhen(photo) && (
              <p className="mt-1 font-body text-xs text-ink-60">{photoWhen(photo)}</p>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                className={`min-h-11 rounded-full border border-ink/15 bg-white px-4 text-xs font-heading font-bold uppercase tracking-wider text-ink disabled:opacity-40 ${focusRing}`}
                onClick={() => setIndex((current) => (current === null ? current : Math.max(0, current - 1)))}
                disabled={index === 0}
              >
                {t('impact.gallery_prev')}
              </button>
              <button
                type="button"
                className={`min-h-11 rounded-full bg-leaf px-4 text-xs font-heading font-bold uppercase tracking-wider text-white ${focusRing}`}
                onClick={close}
              >
                {t('impact.gallery_close')}
              </button>
              <button
                type="button"
                className={`min-h-11 rounded-full border border-ink/15 bg-white px-4 text-xs font-heading font-bold uppercase tracking-wider text-ink disabled:opacity-40 ${focusRing}`}
                onClick={() =>
                  setIndex((current) =>
                    current === null ? current : Math.min(photos.length - 1, current + 1),
                  )
                }
                disabled={index === photos.length - 1}
              >
                {t('impact.gallery_next')}
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}

const NAV = [
  { id: 'glance', key: 'impact.nav.glance' },
  { id: 'reality', key: 'impact.nav.reality' },
  { id: 'pillars', key: 'impact.nav.pillars' },
  { id: 'people', key: 'impact.nav.people' },
  { id: 'deployment-stories', key: 'impact.nav.stories' },
  { id: 'resources', key: 'impact.nav.resources' },
  { id: 'where', key: 'impact.nav.where' },
] as const;

const METRIC_KEYS: Record<string, string> = {
  'Units deployed': 'impact.units',
  'Households impacted': 'impact.households',
  'Tonnes food waste avoided': 'impact.tonnes',
  'Income protected / generated': 'impact.income',
};

export const ImpactPage: React.FC = () => {
  const { t } = useLanguage();
  const [isMethodologyOpen, setIsMethodologyOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>(NAV[0].id);

  const jump = (id: string) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    const marker = 280;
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
      if (!section) return;
      const el = document.getElementById(section);
      if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 100);
    };
    scroll();
    window.addEventListener('popstate', scroll);
    window.addEventListener('ce:navigate', scroll);
    return () => {
      window.removeEventListener('popstate', scroll);
      window.removeEventListener('ce:navigate', scroll);
    };
  }, []);

  return (
    <div className="page-wash w-full text-ink">
      {/* 1. HERO: "Cooling for a Resilient Future" */}
      <PhotoHero
        name="impact"
        alt="A vegetable vendor arranging fresh tomatoes and brinjal on her roadside stall at the edge of a market town in India"
        width={3024}
        height={1296}
        sectionClassName="min-h-[2000px] w-full border-b border-ink/10 md:min-h-[880px]"
        imageClassName="object-[62%_bottom] max-md:object-[82%_bottom]"
        scrimClassName="bg-[linear-gradient(to_bottom,rgb(243_238_227/0.45)_0%,rgb(243_238_227/0)_60%)] max-md:bg-[linear-gradient(to_bottom,rgb(243_238_227/0.65)_0%,rgb(243_238_227/0)_60%)]"
        glowClassName="bg-[radial-gradient(ellipse_60%_50%_at_45%_55%,rgb(243_238_227/0.6),transparent_70%)]"
        edgeClassName="bg-[linear-gradient(to_right,rgb(243_238_227/0.35)_0%,rgb(243_238_227/0)_25%)]"
      >
        <div className="mx-auto max-w-[1200px] px-4 py-14 text-center sm:px-6 sm:py-20 md:py-24">
          <div className="mx-auto max-w-3xl">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-leaf-light text-leaf text-xs font-heading font-extrabold uppercase tracking-wider mb-4 border border-leaf/20">
              <span className="w-2 h-2 rounded-full bg-leaf animate-pulse" />
              {t('impact.badge')}
            </span>

            <h1 className="font-heading font-black text-3xl sm:text-5xl lg:text-6xl text-[#251A10] uppercase tracking-tight leading-[1.1]">
              {t('impact.headline')}
            </h1>
          </div>

          <p className="mx-auto mt-4 max-w-[680px] text-base font-heading font-bold text-[#10240E] sm:text-xl">
            {t('impact.sub')}
          </p>

          <p className="mx-auto mt-3 max-w-[680px] text-xs font-body leading-relaxed text-[#1A1008] sm:text-sm">
            {t('impact.desc')}
          </p>
        </div>
      </PhotoHero>

      <nav
        aria-label={t('impact.nav_label')}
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

      {/* 2. IMPACT AT A GLANCE (4 METRICS, ONE ROW) */}
      <section id="glance" className="w-full scroll-mt-44 bg-white py-14 border-b border-ink/10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="text-center mb-8">
            <h2 className="font-heading font-extrabold text-xs uppercase tracking-widest text-ink-60">
              {t('impact.glance')}
            </h2>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {IMPACT_METRICS.map((metric) => (
              <div
                key={metric.label}
                className={`${liftCardSand} flex min-h-[140px] flex-col items-center justify-center p-6 text-center`}
              >
                <MarigoldBar />
                <div className="text-2xl sm:text-3xl lg:text-4xl font-heading font-black text-leaf tracking-tight">
                  {metric.value.includes('[TBC]') || metric.value.includes('[CONFIRM]')
                    ? t('common.coming_soon')
                    : metric.value}
                </div>
                <span className="font-heading font-bold text-xs uppercase tracking-wider text-ink-60 mt-1.5">
                  {METRIC_KEYS[metric.label] ? t(METRIC_KEYS[metric.label]) : metric.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. WHY IT MATTERS: "Food loss is income loss." */}
      <section id="reality" className="w-full scroll-mt-44 border-b border-ink/10 py-16 sm:py-24">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 items-center gap-8 rounded-[28px] bg-studio-deep px-6 py-10 sm:px-8 lg:grid-cols-12 lg:gap-10">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex items-center gap-3">
                <BrandStripe />
                <span className="text-xs font-heading font-bold uppercase tracking-wider text-leaf">
                  {t('impact.reality')}
                </span>
              </div>
              <h2 className="font-heading font-black text-2xl sm:text-4xl uppercase tracking-wider text-ink leading-tight">
                {t('impact.loss_title')}
              </h2>
              <p className="text-sm sm:text-base text-ink-70 font-body leading-relaxed">
                {t('impact.loss_1')}
              </p>
              <p className="text-sm sm:text-base text-ink-70 font-body leading-relaxed">
                {t('impact.loss_2')}
              </p>
            </div>

            <div className="lg:col-span-5">
              <figure className={`${liftCard} p-4`}>
                <MarigoldBar />
                <RevealImage
                  src="/impact/field-deployment.jpg"
                  alt={t('impact.photo_sub')}
                  className="h-auto w-full rounded-2xl object-contain"
                />
                <figcaption className="mt-3 text-center">
                  <span className="block text-xs font-heading font-bold uppercase tracking-wider text-ink">
                    {t('impact.photo_title')}
                  </span>
                  <p className="mt-1 text-xs text-ink-60 font-body">{t('impact.photo_caption')}</p>
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* 4. THREE PILLARS (Sustainability, Economic Resilience & Livelihoods, Agency & Equity) */}
      <section id="pillars" className="w-full scroll-mt-44 bg-white py-16 sm:py-24 border-b border-ink/10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="font-heading font-black text-2xl sm:text-3xl uppercase tracking-wider text-ink">
              {t('impact.pillars')}
            </h2>
            <p className="text-xs sm:text-sm text-ink-60 font-body mt-1">
              {t('impact.pillars_sub')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Pillar 1: Sustainability */}
            <div className={`${liftCardSand} flex flex-col justify-between p-7`}>
              <MarigoldBar />
              <div>
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-leaf-light text-leaf lift-icon">
                  <Leaf className="w-6 h-6" />
                </div>
                <h3 className="font-heading font-black text-lg uppercase tracking-wider text-ink mb-2">
                  {t('impact.p1')}
                </h3>
                <p className="text-xs sm:text-sm text-ink-70 font-body leading-relaxed">
                  {t('impact.p1_body')}
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-ink/10 text-xs font-bold text-leaf font-heading uppercase">
                {t('impact.p1_foot')}
              </div>
            </div>

            {/* Pillar 2: Economic Resilience & Livelihoods */}
            <div className={`${liftCardSand} flex flex-col justify-between p-7`}>
              <MarigoldBar />
              <div>
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-marigold-light text-ink lift-icon">
                  <TrendingUp className="w-6 h-6 text-leaf" />
                </div>
                <h3 className="font-heading font-black text-lg uppercase tracking-wider text-ink mb-2">
                  {t('impact.p2')}
                </h3>
                <p className="text-xs sm:text-sm text-ink-70 font-body leading-relaxed">
                  {t('impact.p2_body')}
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-ink/10 text-xs font-bold text-leaf font-heading uppercase">
                {t('impact.p2_foot')}
              </div>
            </div>

            {/* Pillar 3: Agency & Equity */}
            <div className={`${liftCardSand} flex flex-col justify-between p-7`}>
              <MarigoldBar />
              <div>
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-light text-ink lift-icon">
                  <Users className="w-6 h-6 text-sky" />
                </div>
                <h3 className="font-heading font-black text-lg uppercase tracking-wider text-ink mb-2">
                  {t('impact.p3')}
                </h3>
                <p className="text-xs sm:text-sm text-ink-70 font-body leading-relaxed">
                  {t('impact.p3_body')}
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-ink/10 text-xs font-bold text-leaf font-heading uppercase">
                {t('impact.p3_foot')}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. THE PEOPLE BEHIND THE NUMBERS (Verified Stories) */}
      <section id="people" className="w-full scroll-mt-44 bg-[#FAF7F0] py-16 sm:py-24 border-b border-ink/10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <SectionHeading
            title={t('impact.people')}
            subtitle={t('impact.people_sub')}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {TESTIMONIAL_STORIES.map((story) => (
              <a
                key={story.id}
                href={testimonialHref(story)}
                className={`${liftCard} flex flex-col justify-between p-6 ${focusRing}`}
              >
                <MarigoldBar />
                <div>
                  {story.image ? (
                    <RevealImage
                      src={story.image}
                      alt={story.customerName}
                      className="mb-4 aspect-[4/3] w-full rounded-2xl border border-ink/10 object-cover object-[center_22%]"
                    />
                  ) : (
                    <div className="mb-4 flex aspect-[4/3] w-full flex-col items-center justify-center rounded-2xl border border-ink/10 bg-sand/60 p-4 text-center">
                      <span className="text-xs font-heading font-extrabold uppercase text-ink">
                        {story.customerName}
                      </span>
                      <span className="text-[11px] text-ink-40 mt-1 font-body">{story.location}</span>
                      <span className="text-[9px] text-ink-40 mt-2 font-mono">
                        // TODO(client): photo
                      </span>
                    </div>
                  )}

                  <span className="text-xs font-bold text-leaf uppercase tracking-wider block">
                    {t(`story.${story.id}.role`)}
                  </span>
                  <span className="text-xs text-ink-60 block mt-0.5 font-medium">{t(`story.${story.id}.crop`)}</span>

                  {t(`story.${story.id}.quote`) !== `story.${story.id}.quote` ? (
                    <blockquote className="mt-3 text-xs text-ink-70 italic font-body leading-relaxed">
                      {t(`story.${story.id}.quote`)}
                    </blockquote>
                  ) : t(`story.${story.id}.summary`) !== `story.${story.id}.summary` ? (
                    <p className="mt-3 text-xs text-ink-70 italic font-body leading-relaxed">
                      {t(`story.${story.id}.summary`)}
                    </p>
                  ) : (
                    <p className="mt-3 text-xs font-heading font-bold text-ink">
                      {t(`story.${story.id}.stat`)}
                    </p>
                  )}
                </div>

                <div className="mt-5 border-t border-ink/10 pt-3">
                  <span className="inline-flex min-h-11 items-center gap-1 text-xs font-heading font-bold uppercase tracking-wider text-leaf">
                    <span>{t('impact.read')}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                  </span>
                </div>
              </a>
            ))}
          </div>
        </div>
      </section>

      <section id="deployment-stories" className="w-full scroll-mt-44 border-b border-ink/10 bg-cream py-16 sm:py-24">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <SectionHeading title={t('deployment_story.list_title')} />
          <div className="grid gap-6 md:grid-cols-2">
            {DEPLOYMENT_STORIES.map((story) => {
              const stateName =
                deploymentsFile.states.find((state) => state.id === story.stateId)?.name ?? story.stateId;
              return (
                <a
                  key={story.slug}
                  href={`/deployment-story/${story.slug}`}
                  className={`${liftCard} block ${focusRing}`}
                >
                  <MarigoldBar />
                  <RevealImage
                    src={story.heroImage}
                    alt={story.heroImageAlt}
                    width={story.heroWidth}
                    height={story.heroHeight}
                    className="aspect-[16/9] w-full object-cover object-top"
                  />
                  <div className="p-6">
                    <h3 className="font-heading text-lg font-extrabold text-ink">{story.title}</h3>
                    <p className="mt-2 text-sm text-ink-60">
                      {stateName} · {story.places.join(', ')}
                    </p>
                    <p className="mt-1 text-sm font-medium text-ink">{story.partners[0]?.name}</p>
                    <p className="mt-4 font-heading text-sm font-bold text-leaf">
                      {t('deployment_story.headline_savings')}
                    </p>
                    <p className="font-heading text-sm font-bold text-leaf">
                      {t('deployment_story.headline_income')}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. HOW WE MEASURE: "Explore our methodology & Impact Thesis" */}
      <section className="w-full border-b border-ink/10 py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="flex flex-col items-start gap-5 rounded-[28px] bg-studio-deep px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex items-start gap-3">
              <BrandStripe />
              <div>
                <h2 className="font-heading font-black text-2xl uppercase tracking-wider text-ink sm:text-3xl">
                  {t('impact.measure')}
                </h2>
                <p className="mt-2 max-w-xl font-body text-xs leading-relaxed text-ink-60 sm:text-sm">
                  {t('impact.measure_body')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsMethodologyOpen(true)}
              className={`${buttonLeaf} shrink-0 cursor-pointer`}
            >
              {t('impact.method_btn')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* 7. RESOURCES ANCHOR (Where footer Resources link & Know More links land) */}
      <section
        id="resources"
        className="w-full scroll-mt-44 bg-sand py-16 sm:py-24 border-b border-ink/10"
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <SectionHeading
            title={t('impact.resources')}
            subtitle={t('impact.resources_sub')}
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className={`${liftCard} flex flex-col justify-between p-6`}>
              <MarigoldBar />
              <div>
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-leaf-light text-leaf lift-icon">
                  <BookOpen className="w-5 h-5" />
                </div>
                <h3 className="font-heading font-bold text-sm uppercase text-ink">
                  {t('impact.r1')}
                </h3>
                <p className="mt-2 text-xs text-ink-60 font-body leading-relaxed">
                  {t('impact.r1_body')}
                </p>
              </div>
              <div className="mt-6 pt-3 border-t border-ink/10 text-xs text-ink-40 font-heading font-semibold">
                // TODO(client): Download PDF link
              </div>
            </div>

            <div className={`${liftCard} flex flex-col justify-between p-6`}>
              <MarigoldBar />
              <div>
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-sky-light text-sky lift-icon">
                  <ShieldCheck className="w-5 h-5 text-leaf" />
                </div>
                <h3 className="font-heading font-bold text-sm uppercase text-ink">
                  {t('impact.r2')}
                </h3>
                <p className="mt-2 text-xs text-ink-60 font-body leading-relaxed">
                  {t('impact.r2_body')}
                </p>
              </div>
              <div className="mt-6 pt-3 border-t border-ink/10 text-xs text-ink-40 font-heading font-semibold">
                // TODO(client): Download PDF link
              </div>
            </div>

            <div className={`${liftCard} flex flex-col justify-between p-6`}>
              <MarigoldBar />
              <div>
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-marigold-light text-ink lift-icon">
                  <Users className="w-5 h-5 text-leaf" />
                </div>
                <h3 className="font-heading font-bold text-sm uppercase text-ink">
                  {t('impact.r3')}
                </h3>
                <p className="mt-2 text-xs text-ink-60 font-body leading-relaxed">
                  {t('impact.r3_body')}
                </p>
              </div>
              <div className="mt-6 pt-3 border-t border-ink/10 text-xs text-ink-40 font-heading font-semibold">
                // TODO(client): Download PDF link
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. FIELD DEPLOYMENT SUMMARY & PHOTO GALLERIES */}
      <section id="where" className="w-full scroll-mt-44 bg-white py-16 border-b border-ink/10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="font-heading font-black text-xl sm:text-2xl uppercase tracking-wider text-ink">
              {t('impact.corridors')}
            </h2>
            <p className="text-xs text-ink-60 font-body mt-1">
              {t('impact.corridors_sub')}
            </p>
          </div>

          {/* TODO(client): stories list Latur (Maharashtra) and Andhra Pradesh, which are not in the deployment list. Confirm. */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {deploymentStates.map((state) => {
              const photos = publishedPhotos(state.photos as DeploymentPhoto[]);
              return (
                <div key={state.id}>
                  <div className={`${liftCardSand} p-4 text-center`}>
                    <MarigoldBar />
                    <span className="font-heading font-bold text-base text-ink block">{state.name}</span>
                    {DEPLOYMENT_STORIES.some((story) => story.stateId === state.id) && (
                      <a
                        href={`/deployment-story/${
                          DEPLOYMENT_STORIES.find((story) => story.stateId === state.id)?.slug
                        }`}
                        className={`mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-leaf px-4 text-[11px] font-heading font-bold uppercase tracking-wider text-white transition-transform duration-200 hover:-translate-y-0.5 ${focusRing}`}
                      >
                        {t('deployment_story.count', {
                          n: DEPLOYMENT_STORIES.filter((story) => story.stateId === state.id).length,
                        })}
                      </a>
                    )}
                  </div>
                  <StatePhotoGallery stateId={state.id} photos={photos} />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 9. STAKEHOLDER AGENCY & FPO ALIGNMENT */}
      <section className="w-full border-b border-ink/10 py-14">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="rounded-[28px] bg-studio-deep px-6 py-8 sm:px-8">
            <div className="flex items-center gap-3">
              <BrandStripe />
              <span className="text-xs font-heading font-bold uppercase tracking-wider text-leaf">
                {t('impact.community')}
              </span>
            </div>
            <h3 className="mt-3 font-heading font-black text-xl uppercase tracking-wider text-ink sm:text-2xl">
              {t('impact.autonomy')}
            </h3>
            <p className="mt-3 max-w-xl font-body text-xs leading-relaxed text-ink-70 sm:text-sm">
              {t('impact.autonomy_body')}
            </p>
          </div>
        </div>
      </section>

      {/* 10. FINAL CTA: "Help us take affordable cooling further." */}
      <section className="w-full py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="rounded-[28px] bg-studio-deep px-6 py-8 sm:px-8">
            <div className="flex items-start gap-3">
              <BrandStripe />
              <div>
                <h2 className="font-heading font-black text-2xl uppercase tracking-wider text-ink sm:text-4xl">
                  {t('impact.cta')}
                </h2>
                <p className="mt-3 max-w-xl font-body text-xs text-ink-60 sm:text-sm">
                  {t('impact.cta_body')}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href="/products" className={`${buttonLeaf} w-full sm:w-auto`}>
                {t('impact.deploy')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="/partner/partner" className={`${buttonQuiet} w-full sm:w-auto`}>
                {t('impact.partner')}
              </a>
              <a href="/contact" className={`${buttonQuiet} w-full sm:w-auto`}>
                {t('impact.contact')}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Methodology Modal */}
      {isMethodologyOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-ink/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsMethodologyOpen(false)}
        >
          <div
            className="relative w-full max-w-xl bg-white rounded-[28px] p-6 sm:p-8 border border-ink/10 shadow-2xl overflow-y-auto max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsMethodologyOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-full text-ink-60 hover:text-ink hover:bg-sand cursor-pointer transition-colors"
              aria-label={t('impact.close')}
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-heading font-black text-xl uppercase tracking-wider text-ink mb-2">
              {t('impact.method_title')}
            </h3>
            <p className="text-xs sm:text-sm text-ink-60 font-body mb-6">
              {t('impact.method_sub')}
            </p>

            <div className="space-y-4 text-xs sm:text-sm text-ink-70 font-body">
              <div className={`${liftCardSand} p-4`}>
                <MarigoldBar />
                <strong className="block text-ink font-heading uppercase text-xs mb-1">
                  {t('impact.m1')}
                </strong>
                {t('impact.m1_body')}
              </div>

              <div className={`${liftCardSand} p-4`}>
                <MarigoldBar />
                <strong className="block text-ink font-heading uppercase text-xs mb-1">
                  {t('impact.m2')}
                </strong>
                {t('impact.m2_body')}
              </div>

              <div className={`${liftCardSand} p-4`}>
                <MarigoldBar />
                <strong className="block text-ink font-heading uppercase text-xs mb-1">
                  {t('impact.m3')}
                </strong>
                {t('impact.m3_body')}
              </div>

              <p className="text-[11px] text-ink-40 italic mt-4">
                // TODO(client): Comprehensive verified Impact Thesis report link
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
