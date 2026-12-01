import { useRef, useSyncExternalStore } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { SHOW_PENDING_CLAIMS } from '../lib/claims';
import { useLanguage } from '../context/LanguageContext';

/** Days on the client timeline. Photos step one stage later than the filenames. */
const STAGES = [
  { day: 1, labelKey: 'science.stage.1', src: '/assets/crops/tomato-day-1.webp', scale: 1, dot: '#7CB342' },
  { day: 3, labelKey: 'science.stage.2', src: '/assets/crops/tomato-box-day-3.webp', scale: 0.92, dot: '#C6A322' },
  { day: 5, labelKey: 'science.stage.5', src: '/assets/crops/tomato-ambient-day-3.webp', scale: 0.82, dot: '#E08A1E' },
  { day: 7, labelKey: 'science.stage.7', src: '/assets/crops/tomato-ambient-day-5.webp', scale: 0.7, dot: '#E05A24' },
  { day: 8, labelKey: 'science.stage.8', src: '/assets/crops/tomato-ambient-day-8.webp', scale: 0.54, dot: '#E23B2F' },
] as const;

const COLUMNS = `repeat(${STAGES.length}, minmax(0, 1fr))`;
const TRACK_INSET = `${100 / (STAGES.length * 2)}%`;
/** One tomato and its caption finish before the next one starts. */
const STEP = 0.85;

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

export function ScienceHeroTimeline() {
  const { t } = useLanguage();
  const reduce = useReducedMotion();
  const still = reduce === true;
  const narrow = useNarrow();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.45 });
  const play = still || inView;
  const travel = narrow ? -18 : -28;
  const lineStops = STAGES.map((_, index) => index / (STAGES.length - 1));

  return (
    <div ref={ref} className="w-full" style={{ containerType: 'inline-size' }}>
      <div className="grid items-end" style={{ gridTemplateColumns: COLUMNS }}>
        {STAGES.map((stage, index) => (
          <div key={stage.day} className="flex justify-center">
            <motion.img
              src={stage.src}
              alt=""
              width={1024}
              height={1024}
              aria-hidden="true"
              className="block h-auto max-w-none object-contain"
              style={{
                width: `${stage.scale * 24}cqw`,
                maskImage: 'radial-gradient(circle at 50% 44%, #000 46%, transparent 72%)',
                WebkitMaskImage: 'radial-gradient(circle at 50% 44%, #000 46%, transparent 72%)',
              }}
              initial={still ? false : { x: travel, rotate: -22, opacity: 0 }}
              animate={play ? { x: 0, rotate: 0, opacity: 1 } : { x: travel, rotate: -22, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22, delay: index * STEP }}
            />
          </div>
        ))}
      </div>

      <div className="relative mt-1">
        <motion.div
          aria-hidden="true"
          className="absolute top-[5px] h-[3px] rounded-full"
          style={{
            left: TRACK_INSET,
            right: TRACK_INSET,
            background: 'linear-gradient(90deg, #7CB342 0%, #C6A322 28%, #E08A1E 52%, #E05A24 76%, #E23B2F 100%)',
            transformOrigin: 'left center',
          }}
          initial={still ? false : { scaleX: 0 }}
          animate={play ? { scaleX: lineStops } : { scaleX: 0 }}
          transition={{ duration: STEP * (STAGES.length - 1), times: lineStops, ease: 'easeOut' }}
        />
        <ol className="grid" style={{ gridTemplateColumns: COLUMNS }}>
          {STAGES.map((stage, index) => (
            <motion.li
              key={stage.day}
              className="flex flex-col items-center text-center"
              initial={still ? false : { opacity: 0, y: 8 }}
              animate={play ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
              transition={{ duration: 0.35, delay: index * STEP }}
            >
              <span
                className="relative z-[1] h-3 w-3 rounded-full border-2 border-[#14100B]"
                style={{ backgroundColor: stage.dot }}
                aria-hidden="true"
              />
              <span className={`mt-2 font-heading text-[11px] font-bold sm:text-xs ${stage.day === 8 ? 'text-[#F0998E]' : 'text-[#EDE8DE]'}`}>
                {t('sci.day_n', { day: stage.day })}
              </span>
              <span className="mt-0.5 max-w-[4.4rem] font-body text-[10px] leading-tight text-[#EDE8DE]/65 sm:max-w-[5.5rem] sm:text-[11px]">
                {t(stage.labelKey)}
              </span>
            </motion.li>
          ))}
        </ol>
      </div>

      {SHOW_PENDING_CLAIMS && (
        <p className="mx-auto mt-4 max-w-md text-center font-body text-[11px] leading-relaxed text-[#EDE8DE]/55" data-claim="confirm">
          {t('science.hero_note')}
          <span className="sr-only"> Pending verification.</span>
        </p>
      )}
    </div>
  );
}
