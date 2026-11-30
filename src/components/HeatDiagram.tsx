import { useRef, useSyncExternalStore } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { SHOW_PENDING_CLAIMS } from '../lib/claims';
import { useLanguage } from '../context/LanguageContext';

/** Circle centres on the square heat-stages image. No crop, so these percentages are the image. */
const STAGES = [
  { labelKey: 'sci.resp', captionKey: 'sci.heat_1', left: '19.3%', mark: '#9A3412' },
  { labelKey: 'sci.ripe', captionKey: 'sci.heat_2', left: '50.3%', mark: '#854D0E' },
  { labelKey: 'sci.decay', captionKey: 'sci.heat_3', left: '81.4%', mark: '#7F1D1D' },
] as const;

const CIRCLE_TOP = '29.3%';
/** Left to right, matching the arrows: each word lands as the one before it settles. */
const WORD_DELAY = [0.2, 0.55, 0.9] as const;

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

const REST_SHADOW = '0 0 0 0px rgba(226,88,34,0)';

function wordMotion(drop: number, delay: number, pulse: boolean, play: boolean) {
  const hidden = { y: drop, opacity: 0, scale: 0.9, boxShadow: REST_SHADOW };
  const shown = {
    y: 0,
    opacity: 1,
    scale: 1,
    boxShadow: pulse
      ? [REST_SHADOW, '0 0 0 6px rgba(226,88,34,.25)', REST_SHADOW]
      : REST_SHADOW,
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

export function HeatDiagram() {
  const { t } = useLanguage();
  const reduce = useReducedMotion();
  const still = reduce === true;
  const narrow = useNarrow();
  const drop = narrow ? -12 : -24;
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { once: true, amount: 0.4 });
  const play = still || inView;
  const labels = STAGES.map((stage, index) => ({
    ...stage,
    n: index + 1,
    label: t(stage.labelKey),
    caption: t(stage.captionKey),
  }));

  return (
    <article>
      <p className="font-heading text-xs font-bold uppercase tracking-wider text-chilli">{t('sci.heat_kicker')}</p>
      <h3 className="mt-1 font-heading text-xl font-semibold text-ink sm:text-2xl">{t('sci.hot')}</h3>
      {SHOW_PENDING_CLAIMS && (
        <p className="mt-2 font-body text-sm leading-relaxed text-ink-60" data-claim="confirm">
          {t('sci.hot_body')}
          <span className="sr-only"> Pending verification.</span>
        </p>
      )}

      <div
        ref={stageRef}
        className="relative mt-4 overflow-hidden rounded-[20px] bg-[#F3EFE8]"
        style={{ aspectRatio: '1 / 1', containerType: 'size' }}
      >
        <picture className="block h-full w-full">
          <source srcSet="/assets/science/heat-stages.webp" type="image/webp" />
          <img
            src="/assets/science/heat-stages.jpg"
            width={1024}
            height={1024}
            alt="A tomato in three stages: respiring under heat, over-ripe, and deteriorating"
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain"
          />
        </picture>

        <ol className="sr-only">
          {labels.map((stage) => (
            <li key={stage.labelKey}>
              {stage.n}. {stage.label}. {stage.caption}
            </li>
          ))}
        </ol>

        <div className="absolute inset-0">
          {labels.map((stage, index) => {
            const motionProps = wordMotion(drop, WORD_DELAY[index], index === 0 && !still, play);
            return (
              <div
                key={stage.labelKey}
                className="absolute z-[2]"
                style={{ left: stage.left, top: CIRCLE_TOP, transform: 'translate(-50%, -50%)' }}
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
