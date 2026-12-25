import { memo } from 'react';

interface SpiceMeterProps {
  level: number; // 0..3
  size?: number;
}

export const SpiceMeter = memo(function SpiceMeter({ level, size = 14 }: SpiceMeterProps) {
  const filled = Math.min(Math.max(level, 0), 3);
  return (
    <span
      className="spice-meter"
      aria-label={`Spice level ${filled} of 3`}
      style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}
    >
      {Array.from({ length: 3 }).map((_, i) => (
        <span
          key={i}
          className="spice-pip"
          style={{
            width: size,
            height: size,
            borderRadius: '50%',
            background: i < filled ? 'var(--danger)' : 'var(--line)',
            boxShadow: i < filled ? '0 0 0 1px color-mix(in srgb, var(--danger) 40%, transparent)' : 'none',
          }}
          aria-hidden="true"
        />
      ))}
    </span>
  );
});
