'use client';

import { forwardRef } from 'react';

interface Option {
  value: string;
  label: string;
}

interface SegmentedControlProps {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  name?: string;
  className?: string;
}

export const SegmentedControl = forwardRef<HTMLDivElement, SegmentedControlProps>(
  ({ options, value, onChange, name = 'seg', className }, ref) => {
    return (
      <div ref={ref} className={['segmented', className ?? ''].filter(Boolean).join(' ')} role="radiogroup">
        {options.map((opt) => (
          <span key={opt.value} style={{ display: 'contents' }}>
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              id={`seg-${opt.value}`}
              className="seg-input"
            />
            <label htmlFor={`seg-${opt.value}`}>{opt.label}</label>
          </span>
        ))}
      </div>
    );
  },
);
SegmentedControl.displayName = 'SegmentedControl';
