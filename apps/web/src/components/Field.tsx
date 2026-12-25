'use client';

import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'label'> {
  label: string;
  hint?: string;
  error?: string;
  children?: ReactNode;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(
  ({ label, hint, error, id, className, ...rest }, _ref) => {
    const fieldId = id ?? label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return (
      <div className={['field', className ?? ''].filter(Boolean).join(' ')}>
        <label htmlFor={fieldId}>{label}</label>
        {rest as any}
        {error && <p className="field-error" id={`${fieldId}-error`} role="alert">{error}</p>}
        {hint && !error && <p className="field-hint" id={`${fieldId}-hint`}>{hint}</p>}
      </div>
    );
  },
);
Field.displayName = 'Field';
