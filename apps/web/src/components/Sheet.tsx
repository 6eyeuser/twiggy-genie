import type { ReactNode, HTMLAttributes } from 'react';
import { SheetInner } from './SheetInner';

interface SheetProps extends HTMLAttributes<HTMLDivElement> {
  open?: boolean;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
}

export function Sheet({ open = true, onClose, children, className, ...rest }: SheetProps) {
  if (!open) return null;
  return (
    <div className={['sheet', 'sheet-open', className ?? ''].filter(Boolean).join(' ')} {...rest}>
      {onClose && (
        <button
          type="button"
          className="sheet-close"
          onClick={onClose}
          aria-label="Close"
          style={{ position: 'absolute', top: 12, right: 12, zIndex: 2 }}
        >
          ×
        </button>
      )}
      <SheetInner>{children}</SheetInner>
    </div>
  );
}
