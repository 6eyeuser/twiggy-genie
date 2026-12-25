import { memo } from 'react';

type VegType = 'veg' | 'nonveg' | 'eggetarian' | 'jain';

interface VegMarkProps {
  type: VegType;
  size?: number;
}

const marks: Record<VegType, string> = {
  veg: 'V',
  jain: 'J',
  eggetarian: 'E',
  nonveg: 'N',
};

export const VegMark = memo(function VegMark({ type, size = 14 }: VegMarkProps) {
  const label = marks[type];
  const color =
    type === 'veg' || type === 'jain'
      ? 'var(--ok)'
      : type === 'eggetarian'
      ? 'var(--warn)'
      : 'var(--text)';

  return (
    <span
      className="veg-mark"
      style={{ color, fontSize: size, fontWeight: 700, lineHeight: 1 }}
      aria-label={`${type} dish`}
    >
      {label}
    </span>
  );
});
