import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { PhotoHero } from '../components/PhotoHero';
import { SectionHeading } from '../components/SectionHeading';
import { TEAM_MEMBERS, type TeamMember } from '../data/mock';
import { PartnerEcosystem } from '../components/PartnerEcosystem';
import milestonesData from '../content/milestones.json';
import { MessageCircle, ShoppingBag, Linkedin, Compass, Target, ArrowRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-cream';

const liftCard =
  'group relative overflow-hidden rounded-[24px] border border-ink/10 bg-white shadow-2xs transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-1.5 hover:shadow-[0_16px_32px_rgba(37,26,16,0.12)]';

const buttonLeaf = `inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-leaf px-7 text-xs font-heading font-bold uppercase tracking-wider text-white shadow-sm transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(72,117,55,0.28)] ${focusRing}`;

const buttonQuiet = `inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-ink/15 bg-white px-7 text-xs font-heading font-bold uppercase tracking-wider text-ink shadow-2xs transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(37,26,16,0.12)] ${focusRing}`;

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

function RevealImage({
  src,
  alt,
  className,
  frameClassName,
}: {
  src: string;
  alt: string;
  className?: string;
  frameClassName?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={`overflow-hidden ${frameClassName ?? ''}`}
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.7, ease: easeOut }}
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={`transition-transform duration-700 ease-out group-hover:scale-[1.04] ${className ?? ''}`}
      />
    </motion.div>
  );
}

const ROLE_KEYS: Record<string, string> = {
  'Founder & CEO': 'team.role.founder',
  'PM – New Product Development': 'team.role.npd',
  'PM – R&D': 'team.role.rnd',
  Engineer: 'team.role.engineer',
  'Impact and Partnerships Manager': 'team.role.impact',
  "Marketing & Founder's Office": 'team.role.marketing',
  Technician: 'team.role.technician',
};

interface Milestone {
  id: string;
  date: string;
  title: string;
  description: string;
  image?: string;
  order: number;
}

const journeyMilestones = [...(milestonesData as Milestone[])].sort((a, b) => {
  const aTime = Date.parse(a.date);
  const bTime = Date.parse(b.date);
  const aDated = !Number.isNaN(aTime);
  const bDated = !Number.isNaN(bTime);
  if (aDated && bDated && aTime !== bTime) return aTime - bTime;
  if (aDated && !bDated) return -1;
  if (!aDated && bDated) return 1;
  return a.order - b.order;
});

const publishedMilestones = journeyMilestones.filter(
  (item) =>
    item.title !== '[TBC]' &&
    item.date !== '[TBC]' &&
    !item.title.includes('[CONFIRM]') &&
    !item.description.includes('[TBC]'),
);

export const AboutPage: React.FC = () => {
  const { t } = useLanguage();
  return (
    <div className="page-wash w-full">
      {/* 1. HERO */}
      <PhotoHero
        name="about"
        alt="Smallholder farmers sorting fresh vegetables into baskets at dawn in a field in eastern India"
        width={3024}
        height={1296}
        sectionClassName="min-h-[1000px] w-full border-b border-ink/5 md:min-h-[640px]"
        imageClassName="object-[center_bottom] max-md:object-[15%_bottom]"
        scrimClassName="bg-[linear-gradient(to_bottom,rgb(243_238_227/0.4)_0%,rgb(243_238_227/0)_60%)] max-md:bg-[linear-gradient(to_bottom,rgb(243_238_227/0.6)_0%,rgb(243_238_227/0)_60%)]"
        glowClassName="bg-[radial-gradient(ellipse_55%_45%_at_50%_55%,rgb(243_238_227/0.55),transparent_70%)]"
      >
        <div className="mx-auto max-w-[1200px] max-w-3xl px-4 py-14 text-center sm:px-6 sm:py-20">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-marigold-light text-ink text-xs font-heading font-bold uppercase tracking-wider mb-4">
            {t('about.badge')}
          </span>

          <h1 className="font-heading font-extrabold text-3xl sm:text-4xl md:text-5xl text-[#251A10] uppercase tracking-tight leading-tight">
            {t('about.headline')}
          </h1>

          <p className="mt-4 text-sm sm:text-base text-[#251A10] font-body leading-relaxed max-w-2xl mx-auto">
            {t('about.intro')}
          </p>
        </div>
      </PhotoHero>

      {/* 2. VISION AND MISSION (Exact copy from client brief) */}
      <section className="w-full border-b border-ink/5 py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="grid grid-cols-1 gap-6 rounded-[28px] bg-studio-deep p-6 sm:p-8 md:grid-cols-2">
            <div className={`${liftCard} p-8`}>
              <MarigoldBar />
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-leaf-light text-leaf transition-transform duration-200 group-hover:scale-105">
                <Compass className="h-6 w-6" />
              </div>
              <h3 className="mb-3 font-heading text-xl font-extrabold uppercase tracking-wider text-ink">
                {t('about.vision_title')}
              </h3>
              <p className="font-body text-sm leading-relaxed text-ink-80 sm:text-base">
                {t('about.vision')}
              </p>
            </div>

            <div className={`${liftCard} p-8`}>
              <MarigoldBar />
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-marigold-light text-leaf transition-transform duration-200 group-hover:scale-105">
                <Target className="h-6 w-6" />
              </div>
              <h3 className="mb-3 font-heading text-xl font-extrabold uppercase tracking-wider text-ink">
                {t('about.mission_title')}
              </h3>
              <p className="font-body text-sm leading-relaxed text-ink-80 sm:text-base">
                {t('about.mission')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. TEAM */}
      <section className="w-full bg-cream py-16 md:py-24 border-b border-ink/5">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <SectionHeading
            title={t('about.team_title')}
            subtitle={t('about.team_sub')}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-6">
            {TEAM_MEMBERS.filter((member): member is TeamMember & { photo: string } => Boolean(member.photo)).map((member) => (
              <div
                key={member.name}
                className={`${liftCard} flex flex-col justify-between p-2.5 sm:p-3`}
              >
                <MarigoldBar />
                <div>
                  <div className="relative mb-3.5 aspect-[588/640] w-full overflow-hidden rounded-[18px] bg-[#E9A93A] shadow-inner sm:rounded-[20px]">
                    <RevealImage
                      src={member.photo}
                      alt={member.name}
                      frameClassName="absolute inset-0"
                      className="h-full w-full object-cover object-center"
                    />
                    {member.linkedin && (
                      <a
                        href={member.linkedin}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="absolute z-10 flex items-center justify-center bg-[#0A66C2] text-white hover:bg-[#004182] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        style={{
                          right: '3.15%',
                          bottom: '1.95%',
                          width: '10%',
                          height: '9.2%',
                          borderRadius: '18%',
                        }}
                        title={`${member.name} on LinkedIn`}
                        aria-label={`${member.name} LinkedIn Profile`}
                      >
                        <Linkedin className="h-[62%] w-[62%]" />
                      </a>
                    )}
                  </div>

                  <div className="px-1.5 pb-2">
                    <h4 className="font-heading font-extrabold text-sm sm:text-base text-ink tracking-tight">
                      {member.name}
                    </h4>
                    <p className="text-xs text-ink-60 mt-0.5 font-body font-medium leading-snug">
                      {ROLE_KEYS[member.role] ? t(ROLE_KEYS[member.role]) : member.role}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. JOURNEY TIMELINE, from src/content/milestones.json */}
      <section className="w-full border-b border-ink/5 py-16 md:py-24">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="rounded-[28px] bg-studio-deep px-6 py-8 sm:px-8">
          <SectionHeading title="OUR JOURNEY" subtitle={t('common.coming_soon')} />

          {publishedMilestones.length > 0 && (
          <>
          <div className="hidden lg:block relative mt-12 mb-8">
            <div
              className="absolute top-7 left-8 right-8 h-1.5 rounded-full overflow-hidden flex -z-0"
              aria-hidden="true"
            >
              <span className="w-1/4 h-full bg-sky" />
              <span className="w-1/4 h-full bg-marigold" />
              <span className="w-1/4 h-full bg-chilli" />
              <span className="w-1/4 h-full bg-leaf" />
            </div>

            <div
              className="grid gap-6 relative z-10"
              style={{
                gridTemplateColumns: `repeat(${journeyMilestones.length}, minmax(0, 1fr))`,
              }}
            >
              {journeyMilestones.map((item, idx) => (
                <div key={item.id} className="flex flex-col items-center text-center">
                  <div className="w-14 h-14 rounded-full bg-white border-2 border-ink flex items-center justify-center font-heading font-extrabold text-xs text-ink shadow-sm mb-4">
                    {String(idx + 1).padStart(2, '0')}
                  </div>
                  <span className="font-heading font-bold text-sm text-leaf">{item.date}</span>
                  <span className="font-heading font-semibold text-xs text-ink mt-1">
                    {item.title}
                  </span>
                  <p className="text-xs text-ink-60 mt-2 font-body leading-relaxed">
                    {item.description}
                  </p>
                  {item.image && item.image !== '[TBC]' && (
                    <RevealImage
                      src={item.image}
                      alt=""
                      className="mt-3 aspect-[4/3] w-full rounded-xl object-cover"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Mobile Vertical Timeline */}
          <div className="lg:hidden relative pl-6 space-y-8 mt-6">
            <div
              className="absolute top-0 bottom-0 left-2 w-1.5 rounded-full overflow-hidden flex flex-col -z-0"
              aria-hidden="true"
            >
              <span className="w-full h-1/4 bg-sky" />
              <span className="w-full h-1/4 bg-marigold" />
              <span className="w-full h-1/4 bg-chilli" />
              <span className="w-full h-1/4 bg-leaf" />
            </div>

            {journeyMilestones.map((item, idx) => (
              <div key={item.id} className="relative pl-6">
                <div className="absolute -left-[23px] top-0 w-6 h-6 rounded-full bg-white border-2 border-ink flex items-center justify-center font-heading font-bold text-[10px] text-ink">
                  {idx + 1}
                </div>
                <span className="font-heading font-bold text-xs text-leaf">{item.date}</span>
                <span className="font-heading font-semibold text-xs text-ink ml-2">
                  {item.title}
                </span>
                <p className="text-xs text-ink-60 mt-1 font-body">{item.description}</p>
                {item.image && item.image !== '[TBC]' && (
                  <RevealImage
                    src={item.image}
                    alt=""
                    className="mt-2 aspect-[4/3] w-full max-w-xs rounded-xl object-cover"
                  />
                )}
              </div>
            ))}
          </div>
          </>
          )}
          </div>
        </div>
      </section>

      <PartnerEcosystem />

      {/* 6. CTA BAND */}
      <section className="w-full py-14">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="rounded-[28px] bg-studio-deep px-6 py-8 sm:px-8">
            <div className="flex items-start gap-3">
              <BrandStripe />
              <div>
                <h2 className="font-heading text-2xl font-extrabold uppercase tracking-wider text-ink sm:text-3xl">
                  Ready to bring ColdEasy to your region?
                </h2>
                <p className="mt-3 max-w-xl font-body text-xs text-ink-60 sm:text-sm">
                  Get in touch directly or view our product catalog.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href="#/products" className={`${buttonLeaf} w-full sm:w-auto`}>
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                View Products
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="https://api.whatsapp.com/send/?phone=919182968542&text&type=phone_number&app_absent=0"
                target="_blank"
                rel="noopener noreferrer"
                className={`${buttonQuiet} w-full sm:w-auto`}
              >
                <MessageCircle className="h-4 w-4 text-leaf" aria-hidden="true" />
                WhatsApp Us
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
