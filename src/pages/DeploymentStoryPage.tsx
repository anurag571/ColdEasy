import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronRight, IndianRupee, PackagePlus, PiggyBank, TrendingDown } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { PlaceholderPill } from '../components/PlaceholderPill';
import {
  DEPLOYMENT_STORIES,
  deploymentStoryBySlug,
  type DeploymentStory,
} from '../content/deployment-stories';
import deploymentsFile from '../content/deployments.json';
import { useLanguage } from '../context/LanguageContext';
import { NotFoundPage } from './NotFoundPage';

const ICONS: Record<string, LucideIcon> = {
  TrendingDown,
  IndianRupee,
  PiggyBank,
  PackagePlus,
};

const NAV = [
  { id: 'background', key: 'deployment_story.nav.background' },
  { id: 'challenges', key: 'deployment_story.nav.challenges' },
  { id: 'intervention', key: 'deployment_story.nav.intervention' },
  { id: 'impact', key: 'deployment_story.nav.impact' },
  { id: 'stories', key: 'deployment_story.nav.stories' },
] as const;

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-cream';

const liftCard =
  'group relative overflow-hidden rounded-[24px] border border-ink/10 bg-white shadow-2xs transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-1.5 hover:shadow-[0_16px_32px_rgba(37,26,16,0.12)]';

const liftCardLeaf =
  'group relative overflow-hidden rounded-[24px] border border-leaf/15 bg-leaf-light shadow-2xs transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-1.5 hover:shadow-[0_16px_32px_rgba(37,26,16,0.12)]';

const easeOut = [0.22, 1, 0.36, 1] as const;

function MarigoldBar() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[3px] origin-left scale-x-0 bg-marigold transition-transform duration-200 group-hover:scale-x-100"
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

function StoryPicture({
  src,
  alt,
  width,
  height,
  priority = false,
  className,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  priority?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const avif = src.replace(/\.webp$/, '.avif');
  const reveal = priority
    ? {
        initial: reduce ? false : { opacity: 0, y: 16 },
        animate: { opacity: 1, y: 0 },
      }
    : {
        initial: reduce ? false : { opacity: 0, y: 28 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.2 },
      };

  return (
    <motion.div
      {...reveal}
      transition={{ duration: 0.7, ease: easeOut }}
      className="group aspect-[4/5] overflow-hidden rounded-[24px] bg-sand"
    >
      <picture>
        <source srcSet={avif} type="image/avif" />
        <img
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className={`h-full w-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04] ${className ?? ''}`}
        />
      </picture>
    </motion.div>
  );
}

function deployedWhen(value: string) {
  const [year, month] = value.split('-');
  const names = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const label = names[Number(month) - 1];
  return label ? `${label} ${year}` : value;
}

export const DeploymentStoryPage: React.FC<{ slug: string }> = ({ slug }) => {
  const story = deploymentStoryBySlug(slug);
  if (!story) return <NotFoundPage />;
  return <DeploymentStory story={story} />;
};

const DeploymentStory: React.FC<{ story: DeploymentStory }> = ({ story }) => {
  const { t } = useLanguage();
  const [activeSection, setActiveSection] = useState<string>(NAV[0].id);
  const stateName =
    deploymentsFile.states.find((state) => state.id === story.stateId)?.name ?? story.stateId;
  const partner = story.partners[0]?.name.replace(' (MHT)', '') ?? '';

  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const previousDescription = meta?.getAttribute('content') ?? '';
    document.title = `${story.title} | ColdEasy`;
    if (meta && story.background[0]) meta.setAttribute('content', story.background[0]);
    return () => {
      document.title = previousTitle;
      if (meta) meta.setAttribute('content', previousDescription);
    };
  }, [story]);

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
  }, [story.slug]);

  useEffect(() => {
    const scrollToProfile = () => {
      const section = new URLSearchParams(window.location.hash.split('?')[1] || '').get('section');
      if (!section || !story.profiles.some((profile) => profile.id === section)) return;
      const el = document.getElementById(section);
      if (!el) return;
      window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    };
    scrollToProfile();
    window.addEventListener('hashchange', scrollToProfile);
    return () => window.removeEventListener('hashchange', scrollToProfile);
  }, [story]);

  const jump = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="page-wash w-full overflow-x-clip pb-16">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-6">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 py-6 text-xs font-heading font-medium text-ink-60"
        >
          <a href="#/" className={`hover:text-leaf ${focusRing}`}>
            {t('deployment_story.breadcrumb_home')}
          </a>
          <ChevronRight className="h-3.5 w-3.5 text-ink-40" aria-hidden="true" />
          <a href="#/impact" className={`hover:text-leaf ${focusRing}`}>
            {t('deployment_story.breadcrumb_impact')}
          </a>
          <ChevronRight className="h-3.5 w-3.5 text-ink-40" aria-hidden="true" />
          <a href="#/impact?section=deployment-stories" className={`hover:text-leaf ${focusRing}`}>
            {t('deployment_story.breadcrumb_stories')}
          </a>
          <ChevronRight className="h-3.5 w-3.5 text-ink-40" aria-hidden="true" />
          <span className="text-ink font-semibold">{story.title}</span>
        </nav>

        <section id="background" className="scroll-mt-44">
          <p className="mb-3 inline-flex rounded-full bg-leaf-light px-3 py-1 text-xs font-heading font-bold uppercase tracking-wider text-leaf">
            {t('deployment_story.badge', { state: stateName })}
          </p>
          <h1 className="max-w-3xl font-heading text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            {story.title}
          </h1>
          <p className="mt-3 text-sm font-medium text-ink-60">
            {t('deployment_story.meta', {
              places: `${story.places.join(' & ')}, ${stateName}`,
              partner,
              when: deployedWhen(story.deployedOn),
            })}
          </p>

          <div className="mt-8 grid items-start gap-6 md:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
            <StoryPicture
              src={story.heroImage}
              alt={story.heroImageAlt}
              width={story.heroWidth}
              height={story.heroHeight}
              priority
            />
            <div className={`${liftCard} space-y-4 p-6 sm:p-8`}>
              <MarigoldBar />
              {story.background.map((paragraph) => (
                <p key={paragraph.slice(0, 24)} className="font-body text-sm leading-relaxed text-ink-80 sm:text-base">
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        </section>

        <nav
          aria-label={t('deployment_story.nav_label')}
          className="sticky top-[6.75rem] z-20 -mx-4 mt-8 overflow-x-auto bg-cream px-4 py-3"
        >
          <div className="flex w-max gap-1 rounded-full border border-ink/10 bg-sand p-1">
            {NAV.map((item) => {
              const selected = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => jump(item.id)}
                  className={`inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-xs font-heading font-bold uppercase tracking-wider transition-colors ${focusRing} ${
                    selected ? 'bg-leaf text-white' : 'text-ink hover:bg-white'
                  }`}
                >
                  {t(item.key)}
                </button>
              );
            })}
          </div>
        </nav>

        <section id="challenges" className="scroll-mt-44 py-12">
          <h2 className="font-heading text-2xl font-extrabold text-ink sm:text-3xl">
            {t('deployment_story.nav.challenges')}
          </h2>
          <p className="mt-4 max-w-3xl font-body text-sm leading-relaxed text-ink-80 sm:text-base">
            {story.challengesIntro}
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {story.challenges.map((item) => (
              <li key={item} className={`${liftCard} px-5 py-4 font-body text-sm leading-relaxed text-ink`}>
                <MarigoldBar />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section id="intervention" className="scroll-mt-44 rounded-[28px] bg-studio-deep px-6 py-10 sm:px-8">
          <div className="flex items-center gap-3">
            <BrandStripe />
            <p className="text-xs font-heading font-bold uppercase tracking-wider text-leaf">
              {t('deployment_story.nav.intervention')}
            </p>
          </div>
          <h2 className="mt-3 font-heading text-2xl font-extrabold text-ink sm:text-3xl">
            {story.intervention.heading}
          </h2>
          <p className="mt-4 font-body text-sm leading-relaxed text-ink-80 sm:text-base">
            {story.intervention.intro}
          </p>
          <div className={`${liftCard} mt-6 p-5 sm:p-6`}>
            <MarigoldBar />
            <h3 className="font-heading text-base font-bold text-ink">{story.intervention.trainingHeading}</h3>
            <p className="mt-2 font-body text-sm leading-relaxed text-ink-80 sm:text-base">
              {story.intervention.training}
            </p>
          </div>
        </section>

        <section id="impact" className="scroll-mt-44 py-12">
          <h2 className="font-heading text-2xl font-extrabold text-ink sm:text-3xl">
            {t('deployment_story.nav.impact')}
          </h2>
          <p className="mt-4 max-w-3xl font-body text-sm leading-relaxed text-ink-80 sm:text-base">
            {story.impactIntro}
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {story.impact.map((card) => {
              const Icon = ICONS[card.icon] ?? TrendingDown;
              return (
                <article key={card.title} className={`${liftCard} p-6`}>
                  <MarigoldBar />
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-leaf-light text-leaf transition-transform duration-200 group-hover:scale-105">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 font-heading text-base font-bold text-ink">{card.title}</h3>
                  <p className="mt-2 font-body text-sm leading-relaxed text-ink-80">{card.body}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="rounded-[28px] bg-studio-deep px-5 py-8 sm:px-8" aria-labelledby="what-changed">
          <div className="flex items-start gap-3">
            <BrandStripe />
            <div>
              <h2 id="what-changed" className="font-heading text-2xl font-extrabold text-ink sm:text-3xl">
                {t('deployment_story.what_changed')}
              </h2>
              <p className="mt-2 font-heading text-lg font-semibold text-leaf">{story.whatChanged.tagline}</p>
            </div>
          </div>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {story.whatChanged.points.map((point, index) => (
              <li key={point} className={`${liftCard} p-5`}>
                <MarigoldBar />
                <p className="font-heading text-2xl font-extrabold tracking-wider text-marigold">
                  {String(index + 1).padStart(2, '0')}
                </p>
                <p className="mt-3 font-body text-sm leading-relaxed text-ink">{point}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="stories" className="scroll-mt-44 space-y-10 py-12">
          <h2 className="font-heading text-2xl font-extrabold text-ink sm:text-3xl">
            {t('deployment_story.nav.stories')}
          </h2>
          {story.profiles.map((profile) => (
            <article
              key={profile.id}
              id={profile.id}
              className="scroll-mt-44 rounded-[26px] border border-ink/10 bg-white p-5 sm:p-8"
            >
              <div className="grid items-start gap-6 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
                <figure>
                  {profile.image ? (
                    <StoryPicture
                      src={profile.image}
                      alt={profile.imageAlt}
                      width={profile.width}
                      height={profile.height}
                    />
                  ) : null}
                  <figcaption className="mt-4">
                    <p className="font-heading text-2xl font-extrabold text-ink">{profile.name}</p>
                    <p className="mt-1 text-sm font-semibold text-leaf">{profile.location}</p>
                    <p className="mt-2 text-xs text-ink-60">{profile.caption}</p>
                  </figcaption>
                </figure>
                <div className="space-y-5">
                {profile.sections.map((section) => (
                  <div key={section.heading}>
                    <h3 className="font-heading text-base font-bold text-ink">{section.heading}</h3>
                    {section.paragraphs.map((paragraph) => (
                      <p
                        key={paragraph.slice(0, 32)}
                        className="mt-2 font-body text-sm leading-relaxed text-ink-80 sm:text-base"
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                ))}
                </div>
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch">
                <div className={`${liftCard} px-4 py-4 text-center`}>
                  <MarigoldBar />
                  <p className="text-[11px] font-heading font-bold uppercase tracking-wider text-ink-60">
                    {t('deployment_story.before')}
                  </p>
                  <p className="mt-1 font-heading text-base font-extrabold text-ink">{profile.stat.before}</p>
                </div>
                <div className="hidden items-center justify-center text-leaf sm:flex" aria-hidden="true">
                  <ArrowRight className="h-5 w-5" />
                </div>
                <div className={`${liftCardLeaf} px-4 py-4 text-center`}>
                  <MarigoldBar />
                  <p className="text-[11px] font-heading font-bold uppercase tracking-wider text-ink-60">
                    {profile.stat.afterLabel}
                  </p>
                  <p className="mt-1 font-heading text-base font-extrabold text-ink">{profile.stat.after}</p>
                </div>
              </div>
            </article>
          ))}
        </section>

        {story.pullQuote ? (
          <blockquote className="rounded-[26px] border-l-4 border-leaf bg-sand px-6 py-8 sm:px-8">
            {!import.meta.env.PROD && story.pullQuote.status === 'paraphrase-pending' ? (
              <span className="mb-4 inline-flex">
                <PlaceholderPill text={t('deployment_story.paraphrase_pending')} />
              </span>
            ) : null}
            <p className="font-heading text-lg font-semibold leading-snug text-ink sm:text-xl">
              “{story.pullQuote.text}”
            </p>
            <footer className="mt-4 text-sm font-medium text-ink-60">— {story.pullQuote.attribution}</footer>
          </blockquote>
        ) : null}

        <section className="mt-12 overflow-hidden rounded-[28px] bg-studio-deep">
          <div className="flex flex-col items-start gap-5 px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex items-start gap-3">
              <BrandStripe />
              <h2 className="max-w-xl font-heading text-xl font-extrabold text-ink sm:text-2xl">
                {t('deployment_story.cta')}
              </h2>
            </div>
            <a
              href="#/contact"
              className={`inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-leaf px-7 text-sm font-heading font-bold uppercase tracking-wider text-white shadow-sm transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(72,117,55,0.28)] ${focusRing}`}
            >
              {t('nav.contact')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </section>

        {DEPLOYMENT_STORIES.length > 1 ? (
          <div className="mt-8 flex items-center justify-between border-t border-ink/10 pt-6 text-xs font-heading font-bold uppercase tracking-wider">
            <span>{t('deployment_story.prev')}</span>
            <span>{t('deployment_story.next')}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
};
