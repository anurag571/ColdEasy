import { StagePathway } from './StagePathway';

/** Circle centres measured on the square humidity-stages image. */
const STAGES = [
  { labelKey: 'sci.moist', left: '19.2%', mark: '#0E5E78' },
  { labelKey: 'sci.weight', left: '50.2%', mark: '#6B5428' },
  { labelKey: 'sci.wilt', left: '81.4%', mark: '#7A3E2E' },
] as const;

export function HumidityDiagram() {
  return (
    <StagePathway
      kickerKey="sci.dry_kicker"
      kickerClassName="text-[#0E5E78]"
      titleKey="sci.dry"
      bodyKey="sci.dry_body"
      alt="A pepper in three stages: losing moisture, losing weight, and wilting"
      webp="/assets/science/humidity-stages.webp"
      jpg="/assets/science/humidity-stages.jpg"
      stages={STAGES}
      circleTop="29.4%"
      pulse="14,94,120"
    />
  );
}
