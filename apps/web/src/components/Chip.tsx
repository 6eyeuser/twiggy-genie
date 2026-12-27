'use client';

import { forwardRef, type ReactNode } from 'react';

interface ChipProps {
  label?: string;
  children?: ReactNode;
  on?: boolean;
  active?: boolean;
  onClick?: () => void;
  variant?: 'default' | 'ok' | 'warn' | 'danger' | 'yellow' | 'red';
  tone?: 'default' | 'yellow' | 'danger' | 'ok' | 'warn' | 'red';
  size?: 'sm' | 'md';
  className?: string;
  disabled?: boolean;
  title?: string;
  role?: string;
}

export const Chip = forwardRef<HTMLButtonElement, ChipProps>(
  ({ label, children, on, active, onClick, variant, tone = 'default', size = 'md', className, disabled, title, role }, ref) => {
    const v = variant ?? tone;
    const isOn = on ?? active ?? false;
    return (
      <button
        ref={ref}
        type="button"
        role={role}
        title={title}
        disabled={disabled}
        className={[
          'chip',
          v !== 'default' ? `chip-${v}` : '',
          v === 'yellow' ? 'chip-yellow' : '',
          size === 'sm' ? 'chip-sm' : '',
          isOn ? 'chip-on' : '',
          className ?? '',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={onClick}
        aria-pressed={isOn}
      >
        {children ?? label}
      </button>
    );
  },
);
Chip.displayName = 'Chip';
