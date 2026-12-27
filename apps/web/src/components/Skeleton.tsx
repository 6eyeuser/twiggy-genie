import type { CSSProperties } from 'react';

export function Skeleton({ width, height = 16, className, style }: { width?: string | number; height?: string | number; className?: string; style?: CSSProperties }) {
  return (
    <span
      className={['skeleton', className ?? ''].filter(Boolean).join(' ')}
      style={{ display: 'block', width: width ?? '100%', height, ...style }}
      aria-hidden="true"
    />
  );
}

export function CardSkeleton() {
  return (
    <div className="restaurant-card" aria-hidden="true">
      <Skeleton height={180} className="restaurant-art" />
      <div className="restaurant-body">
        <Skeleton height={22} width="70%" />
        <Skeleton height={14} width="45%" />
        <Skeleton height={14} width="90%" />
      </div>
    </div>
  );
}

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div className="stack-sm">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height={14} width={i === lines - 1 ? '60%' : '100%'} />
      ))}
    </div>
  );
}
