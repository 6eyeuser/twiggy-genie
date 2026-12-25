import type { HTMLAttributes } from 'react';

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  width?: string | number;
  height?: string | number;
  variant?: 'text' | 'circle' | 'rect';
  className?: string;
}

export function Skeleton({ width, height, variant = 'rect', className, style, ...rest }: SkeletonProps) {
  const w = width != null ? (typeof width === 'number' ? `${width}px` : width) : '100%';
  const h = height != null ? (typeof height === 'number' ? `${height}px` : height) : (variant === 'text' ? '1em' : '1em');
  const base = ['skeleton', `skeleton-${variant}`, className ?? ''].filter(Boolean).join(' ');
  return (
    <div className={base} style={{ width: w, height: h, ...style }} {...rest} />
  );
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={['skeleton-stack', className ?? ''].filter(Boolean).join(' ')}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} variant="text" height={14} width={i === lines - 1 ? '60%' : '100%'} />
      ))}
    </div>
  );
}
