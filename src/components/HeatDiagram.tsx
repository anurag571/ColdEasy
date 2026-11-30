import { StagePathway } from './StagePathway';

/** Circle centres on the square heat-stages image. */
const STAGES = [
  { labelKey: 'sci.resp', captionKey: 'sci.heat_1', left: '19.3%', mark: '#9A3412' },
  { labelKey: 'sci.ripe', captionKey: 'sci.heat_2', left: '50.3%', mark: '#854D0E' },
  { labelKey: 'sci.decay', captionKey: 'sci.heat_3', left: '81.4%', mark: '#7F1D1D' },
] as const;

export function HeatDiagram() {
  return (
    <StagePathway
      kickerKey="sci.heat_kicker"
      kickerClassName="text-chilli"
      titleKey="sci.hot"
      bodyKey="sci.hot_body"
      pending
      alt="A tomato in three stages: respiring under heat, over-ripe, and deteriorating"
      webp="/assets/science/heat-stages.webp"
      jpg="/assets/science/heat-stages.jpg"
      stages={STAGES}
      circleTop="29.3%"
      pulse="226,88,34"
    />
  );
}
