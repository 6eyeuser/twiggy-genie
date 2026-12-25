'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';

type ButtonVariant = 'primary' | 'quiet' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  size?: 'sm' | 'md';
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', loading = false, children, disabled, className, size, ...rest }, ref) => {
    const cls = [
      'btn',
      `btn-${variant}`,
      size === 'sm' ? 'btn-sm' : '',
      loading ? 'btn-loading' : '',
      className ?? '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <button
        ref={ref}
        className={cls}
        disabled={disabled || loading}
        {...rest}
      >
        {loading && <span className="btn-spinner" aria-hidden="true" />}
        <span className="btn-label">{children}</span>
      </button>
    );
  },
);
Button.displayName = 'Button';
