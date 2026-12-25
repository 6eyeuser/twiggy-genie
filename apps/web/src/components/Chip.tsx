'use client';

import { forwardRef } from 'react';

interface ChipProps {
  label: string;
  on?: boolean;
  onClick?: () => void;
  variant?: 'default' | 'ok' | 'warn' | 'danger';
  size?: 'sm' | 'md';
  className?: string;
}

export const Chip = forwardRef<HTMLButtonElement, ChipProps>(
  ({ label, on = false, onClick, variant = 'default', size = 'md', className }, ref) => {
    return (
      <button
        ref={ref}
        type={onClick ? 'button' : 'button'}
        className={['chip', `chip-${variant}`, `chip-${size}`, on ? 'chip-on' : '', className ?? ''].filter(Boolean).join(' ')}
        onClick={onClick}
        aria-pressed={on}
      >
        {label}
      </button>
    );
  },
);
Chip.displayName = 'Chip';
