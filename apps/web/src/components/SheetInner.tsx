import type { ReactNode } from 'react';

interface SheetInnerProps {
  children: ReactNode;
  className?: string;
}

export function SheetInner({ children, className }: SheetInnerProps) {
  return (
    <div className={['sheet-inner', className ?? ''].filter(Boolean).join(' ')}>
      {children}
    </div>
  );
}
