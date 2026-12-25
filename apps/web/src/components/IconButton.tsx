'use client';

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode;
  label?: string;
  variant?: 'primary' | 'quiet' | 'danger';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, label, variant = 'quiet', className, ...rest }, ref) => {
    return (
      <button
        ref={ref}
        className={['btn', `btn-${variant}`, 'btn-icon', className ?? ''].filter(Boolean).join(' ')}
        aria-label={label}
        title={label}
        {...rest}
      >
        {icon}
      </button>
    );
  },
);
IconButton.displayName = 'IconButton';
