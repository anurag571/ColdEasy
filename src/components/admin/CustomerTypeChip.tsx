import { customerSegmentLabel, customerSegmentTone } from '../../lib/customerSegment';

export function CustomerTypeChip({ segment }: { segment: unknown }) {
  const label = customerSegmentLabel(segment);
  if (!label) return <span className="text-xs text-ink-60">Not set</span>;
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${customerSegmentTone(segment)}`}>
      {label}
    </span>
  );
}
