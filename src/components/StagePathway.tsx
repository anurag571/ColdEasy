import { useRef, useSyncExternalStore } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { SHOW_PENDING_CLAIMS } from '../lib/claims';
import { useLanguage } from '../context/LanguageContext';

export type StageLabel = {
  labelKey: string;
  captionKey?: string;
  left: string;
  mark: string;
};

const WORD_DELAY = [0.2, 0.55, 0.9] as const;
const REST_SHADOW = '0 0 0 0px rgba(0,0,0,0)';

function subscribeNarrow(onStoreChange: () => void) {
  const query = window.matchMedia('(max-width: 767px)');
  query.addEventListener('change', onStoreChange);
  return () => query.removeEventListener('change', onStoreChange);
}

function useNarrow() {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia('(max-width: 767px)').matches,
    () => false,
  );
}

function wordMotion(drop: number, delay: number, pulse: string | null, play: boolean) {
  const rest = REST_SHADOW;
  const glow = pulse ? `0 0 0 6px rgba(${pulse},.25)` : rest;
  const hidden = { y: drop, opacity: 0, scale: 0.9, boxShadow: rest };
  const shown = {
    y: 0,
    opacity: 1,
    scale: 1,
    boxShadow: pulse ? [rest, glow, rest] : rest,
  };
  const settle = { type: 'spring' as const, stiffness: 260, damping: 20, delay };
  return {
    initial: hidden,
    animate: play ? shown : hidden,
    transition: {
      y: settle,
      scale: settle,
      opacity: { duration: 0.25, delay },
      boxShadow: pulse ? { duration: 0.9, delay: delay + 0.45, times: [0, 0.5, 1] } : { duration: 0 },
    },
  };
}

export function StagePathway({
  kickerKey,
  kickerClassName,
  titleKey,
  bodyKey,
  pending = false,
  alt,
  webp,
  jpg,
  stages,
  circleTop,
  pulse,
}: {
  kickerKey: string;
  kickerClassName: string;
  titleKey: string;
  bodyKey: string;
  pending?: boolean;
  alt: string;
  webp: string;
  jpg: string;
  stages: readonly StageLabel[];
  circleTop: string;
  /** rgb triplet for the first label's one-time glow, matching the bar in the photo. */
  pulse: string;
}) {
  const { t } = useLanguage();
  const reduce = useReducedMotion();
  const still = reduce === true;
  const narrow = useNarrow();
  const drop = narrow ? -12 : -24;
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { once: true, amount: 0.4 });
  const play = still || inView;
  const showBody = !pending || SHOW_PENDING_CLAIMS;
  const labels = stages.map((stage, index) => ({
    ...stage,
    n: index + 1,
    label: t(stage.labelKey),
    caption: stage.captionKey ? t(stage.captionKey) : '',
  }));

  return (
    <article>
      <p className={`font-heading text-xs font-bold uppercase tracking-wider ${kickerClassName}`}>{t(kickerKey)}</p>
      <h3 className="mt-1 font-heading text-xl font-semibold text-ink sm:text-2xl">{t(titleKey)}</h3>
      {showBody && (
        <p className="mt-2 font-body text-sm leading-relaxed text-ink-60" data-claim={pending ? 'confirm' : undefined}>
          {t(bodyKey)}
          {pending && <span className="sr-only"> Pending verification.</span>}
        </p>
      )}

      <div
        ref={stageRef}
        className="relative mt-4 overflow-hidden rounded-[20px] bg-[#F3EFE8]"
        style={{ aspectRatio: '1 / 1', containerType: 'size' }}
      >
        <picture className="block h-full w-full">
          <source srcSet={webp} type="image/webp" />
          <img
            src={jpg}
            width={1024}
            height={1024}
            alt={alt}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain"
          />
        </picture>

        <ol className="sr-only">
          {labels.map((stage) => (
            <li key={stage.labelKey}>
              {stage.n}. {stage.label}
              {stage.caption ? `. ${stage.caption}` : ''}
            </li>
          ))}
        </ol>

        <div className="absolute inset-0">
          {labels.map((stage, index) => {
            const motionProps = wordMotion(drop, WORD_DELAY[index], index === 0 && !still ? pulse : null, play);
            return (
              <div
                key={stage.labelKey}
                className="absolute z-[2]"
                style={{ left: stage.left, top: circleTop, transform: 'translate(-50%, -50%)' }}
              >
                <motion.span
                  aria-hidden="true"
                  className="inline-flex items-center justify-center whitespace-nowrap rounded-full font-body font-medium text-[#251A10]"
                  style={{
                    backgroundColor: '#FFFcf8',
                    border: '1px solid #2B2B2B',
                    gap: '0.4em',
                    minWidth: '5.2cqw',
                    height: 'clamp(28px, 4.6cqh, 40px)',
                    padding: '0 clamp(8px, 1.1cqw, 12px)',
                    fontSize: 'clamp(10px, 2.15cqw, 13px)',
                    letterSpacing: '0.01em',
                    lineHeight: 1,
                  }}
                  initial={still ? false : motionProps.initial}
                  animate={still ? { y: 0, opacity: 1, scale: 1, boxShadow: REST_SHADOW } : motionProps.animate}
                  transition={motionProps.transition}
                >
                  <span
                    className="font-heading font-bold tabular-nums"
                    style={{ fontSize: '0.78em', letterSpacing: '0.04em', color: stage.mark }}
                  >
                    {stage.n}
                  </span>
                  {stage.label}
                </motion.span>
              </div>
            );
          })}
        </div>
      </div>
    </article>
  );
}
