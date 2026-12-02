import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  motion,
  useInView,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { Check, X } from 'lucide-react';
import { SectionHeading } from './SectionHeading';
import { useLanguage } from '../context/LanguageContext';

type PointType = 'check' | 'cross' | 'none';

type Row = { fridge: PointType; cold: PointType; fridgeKey: string; coldKey: string };

const ROWS: Row[] = [
  { fridge: 'cross', cold: 'check', fridgeKey: 'comparison.pt1_fridge', coldKey: 'comparison.pt1_coldeasy' },
  { fridge: 'check', cold: 'cross', fridgeKey: 'comparison.pt2_fridge', coldKey: 'comparison.pt2_coldeasy' },
  { fridge: 'cross', cold: 'check', fridgeKey: 'comparison.pt3_fridge', coldKey: 'comparison.pt3_coldeasy' },
  { fridge: 'cross', cold: 'check', fridgeKey: 'comparison.pt4_fridge', coldKey: 'comparison.pt4_coldeasy' },
  { fridge: 'none', cold: 'none', fridgeKey: 'comparison.pt5_fridge', coldKey: 'comparison.pt5_coldeasy' },
];

const FRIDGE_BOX = { left: '1.42%', top: '1.86%', width: '49.89%', height: '94.44%' } as const;
const CRATE_BOX = { left: '48.50%', top: '48.17%', width: '50.08%', height: '48.12%' } as const;

const MEET_EASE = [0.22, 1, 0.36, 1] as const;

const BADGE_SHOW = {
  y: { type: 'spring' as const, stiffness: 520, damping: 16, mass: 0.9 },
  opacity: { duration: 0.12, ease: 'linear' as const },
  rotate: { duration: 0.3, ease: 'easeOut' as const },
};

const BADGE_HIDE = {
  y: { duration: 0.25, ease: 'easeIn' as const },
  opacity: { duration: 0.25, ease: 'easeIn' as const },
  rotate: { duration: 0.25, ease: 'easeIn' as const },
};

function subscribeOneShot(onStoreChange: () => void) {
  const query = window.matchMedia('(max-width: 767px), (pointer: coarse)');
  query.addEventListener('change', onStoreChange);
  return () => query.removeEventListener('change', onStoreChange);
}

function usePrefersOneShot() {
  return useSyncExternalStore(
    subscribeOneShot,
    () => window.matchMedia('(max-width: 767px), (pointer: coarse)').matches,
    () => false,
  );
}

function subscribeDark(onStoreChange: () => void) {
  const observer = new MutationObserver(onStoreChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

function useIsDark() {
  return useSyncExternalStore(
    subscribeDark,
    () => document.documentElement.classList.contains('dark'),
    () => false,
  );
}

const PointIcon: React.FC<{ type: PointType }> = ({ type }) => {
  if (type === 'check') {
    return (
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-leaf text-white">
        <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
      </span>
    );
  }
  if (type === 'cross') {
    return (
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-chilli text-white">
        <X className="h-3 w-3 stroke-[3]" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink/10 text-[11px] font-bold text-ink-60">
      —
    </span>
  );
};

function SideLabel({ align, title, detail }: { align: 'left' | 'right'; title: string; detail: string }) {
  const titleColor = align === 'right' ? 'text-[#5B5B5B] dark:text-[#E7E2DA]' : 'text-[#213D24] dark:text-[#D5E4C8]';
  return (
    <div className={align === 'right' ? 'text-right' : 'text-left'}>
      <p className={`font-heading text-[20px] font-semibold leading-tight ${titleColor}`}>{title}</p>
      <p className="mt-1 font-body text-[13px] leading-snug text-[#6E6A64] dark:text-[#D2CDC4]">{detail}</p>
    </div>
  );
}

function Cutout({
  webp,
  png,
  width,
  height,
  alt,
}: {
  webp: string;
  png: string;
  width: number;
  height: number;
  alt: string;
}) {
  return (
    <picture className="block h-full w-full">
      <source srcSet={webp} type="image/webp" />
      <img
        src={png}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        className="block h-full w-full"
      />
    </picture>
  );
}

function FridgeArt({ idle, dim }: { idle: boolean; dim: boolean }) {
  const { t } = useLanguage();
  const image = (
    <Cutout
      webp="/assets/compare/fridge.webp"
      png="/assets/compare/fridge.png"
      width={798}
      height={1153}
      alt={t('comparison.fridge_title')}
    />
  );
  if (!dim) {
    return <div className="h-full w-full" style={{ filter: 'saturate(0.8) brightness(0.97)' }}>{image}</div>;
  }
  return (
    <motion.div
      className="h-full w-full"
      animate={{ filter: idle ? 'saturate(0.8) brightness(0.97)' : 'saturate(1) brightness(1)' }}
      transition={{ duration: idle ? 0.8 : 0.35 }}
    >
      {image}
    </motion.div>
  );
}

function BoxArt({ floating, still = false }: { floating: boolean; still?: boolean }) {
  const { t } = useLanguage();
  const image = (
    <div className="relative z-[1] h-full">
      <Cutout
        webp="/assets/compare/box.webp"
        png="/assets/compare/box.png"
        width={801}
        height={588}
        alt={t('comparison.coldeasy_title')}
      />
    </div>
  );
  if (still) {
    return <div className="relative h-full w-full">{image}</div>;
  }
  return (
    <motion.div
      className="relative h-full w-full"
      animate={floating ? { y: [0, -3, 0] } : { y: 0 }}
      transition={floating ? { duration: 4, ease: 'easeInOut', repeat: Infinity } : { duration: 0.3 }}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[6%] left-[8%] right-[14%] z-0 h-3 origin-center"
        style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,.28), transparent 70%)' }}
        animate={floating ? { scaleX: [1, 0.96, 1] } : { scaleX: 1 }}
        transition={floating ? { duration: 4, ease: 'easeInOut', repeat: Infinity } : { duration: 0.3 }}
      />
      {image}
    </motion.div>
  );
}

function FloorShadow({ impact, live }: { impact: number; live: boolean }) {
  const dark = useIsDark();
  const base = dark ? 0.25 : 0.1;
  if (!live) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[2%] left-[12%] right-[6%] z-0 h-6 opacity-10 dark:opacity-25"
        style={{ background: 'radial-gradient(ellipse at center, #000, transparent 70%)' }}
      />
    );
  }
  return (
    <motion.div
      key={`${impact}-${dark ? 'd' : 'l'}`}
      aria-hidden="true"
      className="pointer-events-none absolute bottom-[2%] left-[12%] right-[6%] z-0 h-6"
      style={{ background: 'radial-gradient(ellipse at center, #000, transparent 70%)' }}
      initial={{ opacity: base }}
      animate={impact > 0 ? { opacity: [base, base + 0.06, base] } : { opacity: base }}
      transition={{ duration: impact > 0 ? 0.18 : 0.2 }}
    />
  );
}

function VsBadge({
  met,
  impact,
  live,
  onLand,
}: {
  met: boolean;
  impact: number;
  live: boolean;
  onLand?: () => void;
}) {
  const metRef = useRef(met);
  metRef.current = met;
  const dropped = useRef(false);

  useEffect(() => {
    if (!met) dropped.current = false;
  }, [met]);

  if (!live) {
    return (
      <div
        aria-hidden="true"
        className="absolute top-[73.5%] left-[49.9%] z-[2] flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 md:h-14 md:w-14"
        style={{
          backgroundColor: '#FFFFFF',
          borderColor: 'rgba(33,61,36,.12)',
          boxShadow: '0 4px 12px rgba(0,0,0,.10)',
        }}
      >
        <span className="font-heading text-[12px] font-bold tracking-[0.08em] text-[#213D24] md:text-[14px]">VS</span>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="pointer-events-none absolute top-[73.5%] left-[49.9%] z-[2] -translate-x-1/2 -translate-y-1/2">
      <motion.div
        className="flex h-10 w-10 items-center justify-center rounded-full border-2 md:h-14 md:w-14"
        style={{
          backgroundColor: '#FFFFFF',
          borderColor: 'rgba(33,61,36,.12)',
          boxShadow: '0 4px 12px rgba(0,0,0,.10)',
        }}
        initial={false}
        animate={met ? { y: 0, opacity: 1, rotate: 0 } : { y: '-260%', opacity: 0, rotate: -12 }}
        transition={met ? BADGE_SHOW : BADGE_HIDE}
        onAnimationComplete={() => {
          if (!metRef.current || dropped.current) return;
          dropped.current = true;
          onLand?.();
        }}
      >
        <motion.span
          key={impact}
          className="font-heading text-[12px] font-bold tracking-[0.08em] text-[#213D24] md:text-[14px]"
          initial={{ scaleX: 1, scaleY: 1 }}
          animate={impact > 0 ? { scaleY: [1, 0.88, 1], scaleX: [1, 1.08, 1] } : { scaleX: 1, scaleY: 1 }}
          transition={{ duration: 0.18 }}
        >
          VS
        </motion.span>
      </motion.div>
    </div>
  );
}

function PointColumn({ side }: { side: 'fridge' | 'box' }) {
  const { t } = useLanguage();
  const title = side === 'fridge' ? t('comparison.fridge_title') : t('comparison.coldeasy_title');
  const titleClass =
    side === 'fridge'
      ? 'mb-3 font-heading text-base font-semibold text-[#5B5B5B] md:hidden dark:text-[#E7E2DA]'
      : 'mb-3 font-heading text-base font-semibold text-[#213D24] md:hidden dark:text-[#D5E4C8]';
  const card =
    side === 'fridge'
      ? 'flex items-start gap-2 rounded-xl border border-ink/10 bg-white px-2.5 py-2 sm:px-3 sm:py-2.5'
      : 'flex items-start gap-2 rounded-xl border border-leaf/20 bg-leaf-light/50 px-2.5 py-2 sm:px-3 sm:py-2.5';

  return (
    <div>
      <h3 className={titleClass}>{title}</h3>
      <ul className="space-y-2">
        {ROWS.map((row) => {
          const key = side === 'fridge' ? row.fridgeKey : row.coldKey;
          const type = side === 'fridge' ? row.fridge : row.cold;
          return (
            <li key={key} className={card}>
              <PointIcon type={type} />
              <p className={`font-body text-[12px] leading-snug text-ink sm:text-sm ${side === 'box' ? 'font-medium' : ''}`}>
                {t(key)}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const checklistGrid = 'mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-8';

function StaticChecklist() {
  return (
    <div className={checklistGrid}>
      <PointColumn side="fridge" />
      <PointColumn side="box" />
    </div>
  );
}

function OnceChecklist() {
  const ref = useRef<HTMLDivElement>(null);
  const entered = useInView(ref, { once: true, amount: 0.4 });
  const piece = { duration: 0.55, ease: MEET_EASE };

  return (
    <div ref={ref} className={checklistGrid}>
      <motion.div
        initial={{ opacity: 0, x: '-30%' }}
        animate={entered ? { opacity: 1, x: '0%' } : { opacity: 0, x: '-30%' }}
        transition={piece}
        style={{ willChange: 'transform' }}
      >
        <PointColumn side="fridge" />
      </motion.div>
      <motion.div
        initial={{ opacity: 0, x: '30%' }}
        animate={entered ? { opacity: 1, x: '0%' } : { opacity: 0, x: '30%' }}
        transition={piece}
        style={{ willChange: 'transform' }}
      >
        <PointColumn side="box" />
      </motion.div>
    </div>
  );
}

function ScrollChecklist() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'center center'] });
  const p = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.4 });
  const leftX = useTransform(p, [0, 0.85], ['-35%', '0%'], { clamp: true });
  const rightX = useTransform(p, [0, 0.85], ['35%', '0%'], { clamp: true });
  const opacity = useTransform(p, [0, 0.35], [0, 1], { clamp: true });

  return (
    <div ref={ref} className={checklistGrid}>
      <motion.div style={{ x: leftX, opacity, willChange: 'transform' }}>
        <PointColumn side="fridge" />
      </motion.div>
      <motion.div style={{ x: rightX, opacity, willChange: 'transform' }}>
        <PointColumn side="box" />
      </motion.div>
    </div>
  );
}

function ComparisonFrame({
  stageRef,
  children,
  checklist,
}: {
  stageRef?: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
  checklist: 'scroll' | 'once' | 'static';
}) {
  const { t } = useLanguage();
  const fridgeTitle = t('comparison.fridge_title');
  const boxTitle = t('comparison.coldeasy_title');
  const fridgeSub = t('comparison.fridge_sub');
  const boxSub = t('comparison.coldeasy_sub');

  return (
    <section id="comparison" className="home-fade home-fade-sellers relative w-full bg-sand py-12 md:py-16">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-6">
        <SectionHeading title={t('comparison.title')} isCentered className="mb-5 md:mb-6" titleClassName="copy-reveal" />

        <div className="mb-4 grid grid-cols-2 gap-4 md:hidden">
          <SideLabel align="right" title={fridgeTitle} detail={fridgeSub} />
          <SideLabel align="left" title={boxTitle} detail={boxSub} />
        </div>

        <div className="md:grid md:grid-cols-[minmax(7.5rem,1fr)_minmax(0,560px)_minmax(7.5rem,1fr)] md:items-center md:gap-4 lg:gap-6">
          <div className="hidden md:block">
            <SideLabel align="right" title={fridgeTitle} detail={fridgeSub} />
          </div>

          <div
            className="mx-auto w-full max-w-[560px] overflow-hidden rounded-[24px] bg-[linear-gradient(90deg,#EFEBE4_0%,#EFEBE4_42%,#E6EFDF_58%,#E6EFDF_100%)] px-6 py-8 shadow-[0_10px_30px_rgba(0,0,0,0.06)] dark:bg-[linear-gradient(90deg,#23211E_0%,#23211E_42%,#1C2619_58%,#1C2619_100%)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.25)]"
          >
            <div ref={stageRef} className="relative w-full" style={{ aspectRatio: '1600 / 1221' }}>
              {children}
            </div>
          </div>

          <div className="hidden md:block">
            <SideLabel align="left" title={boxTitle} detail={boxSub} />
          </div>
        </div>

        {checklist === 'scroll' ? <ScrollChecklist /> : checklist === 'once' ? <OnceChecklist /> : <StaticChecklist />}
      </div>
    </section>
  );
}

function useIdle(met: boolean, stageRef: React.RefObject<HTMLDivElement | null>) {
  const [idle, setIdle] = useState(false);
  const onScreen = useInView(stageRef, { amount: 0.2 });

  useEffect(() => {
    if (!met) {
      setIdle(false);
      return;
    }
    const timer = window.setTimeout(() => setIdle(true), 400);
    return () => window.clearTimeout(timer);
  }, [met]);

  return { idle, floating: idle && onScreen };
}

function ScrollComparison() {
  const stageRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: stageRef, offset: ['start end', 'center center'] });
  const p = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.4 });
  const fridgeX = useTransform(p, [0, 0.85], ['-35%', '0%'], { clamp: true });
  const boxX = useTransform(p, [0, 0.85], ['35%', '0%'], { clamp: true });
  const pieceOpacity = useTransform(p, [0, 0.35], [0, 1], { clamp: true });
  const [met, setMet] = useState(false);
  const [impact, setImpact] = useState(0);
  const { idle, floating } = useIdle(met, stageRef);

  useMotionValueEvent(p, 'change', (value) => {
    setMet((current) => {
      if (value >= 0.86 && !current) return true;
      if (value <= 0.55 && current) return false;
      return current;
    });
  });

  useEffect(() => {
    if (p.get() >= 0.86) setMet(true);
  }, [p]);

  return (
    <ComparisonFrame stageRef={stageRef} checklist="scroll">
      <FloorShadow impact={impact} live />
      <ScrollPiece box={FRIDGE_BOX} x={fridgeX} opacity={pieceOpacity}>
        <FridgeArt idle={idle} dim />
      </ScrollPiece>
      <ScrollPiece box={CRATE_BOX} x={boxX} opacity={pieceOpacity}>
        <BoxArt floating={floating} />
      </ScrollPiece>
      <VsBadge
        met={met}
        impact={impact}
        live
        onLand={() => setImpact((count) => count + 1)}
      />
    </ComparisonFrame>
  );
}

function ScrollPiece({
  box,
  x,
  opacity,
  children,
}: {
  box: { left: string; top: string; width: string; height: string };
  x: MotionValue<string>;
  opacity: MotionValue<number>;
  children: React.ReactNode;
}) {
  return (
    <motion.div className="absolute z-[1]" style={{ ...box, x, opacity, willChange: 'transform' }}>
      {children}
    </motion.div>
  );
}

function OnceComparison() {
  const stageRef = useRef<HTMLDivElement>(null);
  const entered = useInView(stageRef, { once: true, amount: 0.5 });
  const [met, setMet] = useState(false);
  const [impact, setImpact] = useState(0);
  const landed = useRef(new Set<string>());
  const { idle, floating } = useIdle(met, stageRef);

  const markLanded = (id: string) => {
    if (!entered || landed.current.has(id)) return;
    landed.current.add(id);
    if (landed.current.size >= 2) setMet(true);
  };

  const piece = {
    initial: { opacity: 0 },
    transition: { duration: 0.55, ease: MEET_EASE },
  };

  return (
    <ComparisonFrame stageRef={stageRef} checklist="once">
      <FloorShadow impact={impact} live />
      <motion.div
        className="absolute z-[1]"
        style={{ ...FRIDGE_BOX, willChange: 'transform' }}
        initial={{ ...piece.initial, x: '-30%' }}
        animate={entered ? { x: '0%', opacity: 1 } : { x: '-30%', opacity: 0 }}
        transition={piece.transition}
        onAnimationComplete={() => markLanded('fridge')}
      >
        <FridgeArt idle={idle} dim />
      </motion.div>
      <motion.div
        className="absolute z-[1]"
        style={{ ...CRATE_BOX, willChange: 'transform' }}
        initial={{ ...piece.initial, x: '30%' }}
        animate={entered ? { x: '0%', opacity: 1 } : { x: '30%', opacity: 0 }}
        transition={piece.transition}
        onAnimationComplete={() => markLanded('box')}
      >
        <BoxArt floating={floating} />
      </motion.div>
      <VsBadge met={met} impact={impact} live onLand={() => setImpact((count) => count + 1)} />
    </ComparisonFrame>
  );
}

function StaticComparison() {
  return (
    <ComparisonFrame checklist="static">
      <FloorShadow impact={0} live={false} />
      <div className="absolute z-[1]" style={FRIDGE_BOX}>
        <FridgeArt idle dim={false} />
      </div>
      <div className="absolute z-[1]" style={CRATE_BOX}>
        <BoxArt floating={false} still />
      </div>
      <VsBadge met live={false} impact={0} />
    </ComparisonFrame>
  );
}

export const ComparisonSection: React.FC = () => {
  const reduce = useReducedMotion();
  const oneShot = usePrefersOneShot();
  if (reduce) return <StaticComparison />;
  if (oneShot) return <OnceComparison />;
  return <ScrollComparison />;
};
