import React, { useEffect } from 'react';
import { ChevronRight, IndianRupee, PackagePlus, PiggyBank, TrendingDown } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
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
  const avif = src.replace(/\.webp$/, '.avif');
  return (
    <picture>
      <source srcSet={avif} type="image/avif" />
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        className={className}
      />
    </picture>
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

        <section id="background" className="scroll-mt-36">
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

          <div className="mt-8 grid items-start gap-6 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
            <figure className="overflow-hidden rounded-[26px] border border-ink/10 bg-sand">
              <StoryPicture
                src={story.heroImage}
                alt={story.heroImageAlt}
                width={story.heroWidth}
                height={story.heroHeight}
                priority
                className="h-auto w-full object-cover object-top"
              />
            </figure>
            <div className="space-y-4 rounded-[26px] border border-ink/10 bg-sand p-6 sm:p-8">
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
          className="sticky top-[6.75rem] z-20 -mx-4 mt-8 overflow-x-auto bg-cream/90 px-4 py-3 backdrop-blur-md"
        >
          <div className="flex w-max gap-2">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => jump(item.id)}
                className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border border-ink/10 bg-white px-4 text-xs font-heading font-bold uppercase tracking-wider text-ink hover:border-leaf hover:text-leaf ${focusRing}`}
              >
                {t(item.key)}
              </button>
            ))}
          </div>
        </nav>

        <section id="challenges" className="scroll-mt-36 py-12">
          <h2 className="font-heading text-2xl font-extrabold text-ink sm:text-3xl">
            {t('deployment_story.nav.challenges')}
          </h2>
          <p className="mt-4 max-w-3xl font-body text-sm leading-relaxed text-ink-80 sm:text-base">
            {story.challengesIntro}
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {story.challenges.map((item) => (
              <li
                key={item}
                className="rounded-[24px] border border-ink/10 bg-white px-5 py-4 font-body text-sm leading-relaxed text-ink"
              >
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section id="intervention" className="scroll-mt-36 rounded-[26px] bg-sand px-6 py-10 sm:px-8">
          <p className="text-xs font-heading font-bold uppercase tracking-wider text-leaf">
            {t('deployment_story.nav.intervention')}
          </p>
          <h2 className="mt-2 font-heading text-2xl font-extrabold text-ink sm:text-3xl">
            {story.intervention.heading}
          </h2>
          <p className="mt-4 font-body text-sm leading-relaxed text-ink-80 sm:text-base">
            {story.intervention.intro}
          </p>
          <div className="mt-6 rounded-[24px] border border-ink/10 bg-white p-5 sm:p-6">
            <h3 className="font-heading text-base font-bold text-ink">{story.intervention.trainingHeading}</h3>
            <p className="mt-2 font-body text-sm leading-relaxed text-ink-80 sm:text-base">
              {story.intervention.training}
            </p>
          </div>
        </section>

        <section id="impact" className="scroll-mt-36 py-12">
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
                <article key={card.title} className="rounded-[26px] border border-ink/10 bg-white p-6">
                  <Icon className="h-6 w-6 text-leaf" aria-hidden="true" />
                  <h3 className="mt-4 font-heading text-base font-bold text-ink">{card.title}</h3>
                  <p className="mt-2 font-body text-sm leading-relaxed text-ink-80">{card.body}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="rounded-[26px] bg-ink px-6 py-8 text-cream sm:px-8" aria-labelledby="what-changed">
          <h2 id="what-changed" className="font-heading text-2xl font-extrabold sm:text-3xl">
            {t('deployment_story.what_changed')}
          </h2>
          <p className="mt-3 font-heading text-lg font-semibold text-marigold">{story.whatChanged.tagline}</p>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {story.whatChanged.points.map((point, index) => (
              <li key={point}>
                <p className="font-heading text-sm font-bold tracking-wider text-marigold">
                  {String(index + 1).padStart(2, '0')}
                </p>
                <p className="mt-2 font-body text-sm leading-relaxed text-cream">{point}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="stories" className="scroll-mt-36 space-y-10 py-12">
          <h2 className="font-heading text-2xl font-extrabold text-ink sm:text-3xl">
            {t('deployment_story.nav.stories')}
          </h2>
          {story.profiles.map((profile, index) => (
            <article
              key={profile.id}
              className="rounded-[26px] border border-ink/10 bg-white p-5 sm:p-8"
            >
              <div
                className={`grid items-start gap-6 md:grid-cols-2 ${
                  index % 2 === 1 ? 'md:[&>figure]:order-2' : ''
                }`}
              >
                <figure>
                  {profile.image ? (
                    <StoryPicture
                      src={profile.image}
                      alt={profile.imageAlt}
                      width={profile.width}
                      height={profile.height}
                      className="h-auto w-full rounded-[24px] object-cover object-top"
                    />
                  ) : null}
                  <figcaption className="mt-2 text-center text-xs text-ink-60">{profile.caption}</figcaption>
                </figure>
                <div>
                  <p className="font-heading text-2xl font-extrabold text-ink">{profile.name}</p>
                  <p className="mt-1 text-sm font-semibold text-leaf">{profile.location}</p>
                </div>
              </div>
              <div className="mt-6 space-y-5">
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
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="rounded-[24px] bg-sand px-4 py-4 text-center">
                  <p className="text-[11px] font-heading font-bold uppercase tracking-wider text-ink-60">
                    {t('deployment_story.before')}
                  </p>
                  <p className="mt-1 font-heading text-base font-extrabold text-ink">{profile.stat.before}</p>
                </div>
                <div className="rounded-[24px] bg-marigold/15 px-4 py-4 text-center">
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

        <section className="mt-12 rounded-[26px] border border-ink/10 bg-white px-6 py-8 text-center">
          <h2 className="font-heading text-xl font-extrabold text-ink sm:text-2xl">
            {t('deployment_story.cta')}
          </h2>
          <a
            href="#/contact"
            className={`mt-5 inline-flex min-h-11 items-center rounded-full bg-leaf px-6 text-xs font-heading font-bold uppercase tracking-wider text-white hover:bg-leaf/90 ${focusRing}`}
          >
            {t('nav.contact')}
          </a>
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
