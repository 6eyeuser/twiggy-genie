import { memo } from 'react';

interface PriceTextProps {
  paise: number;
  className?: string;
  weight?: number;
}

/** Rupee price. Always uses the Archivo UI font, which includes the rupee sign. */
export const PriceText = memo(function PriceText({ paise, className, weight }: PriceTextProps) {
  return (
    <span className={['price-tag', className ?? ''].filter(Boolean).join(' ')} style={{ fontWeight: weight ?? 900 }}>
      ₹{(paise / 100).toLocaleString('en-IN')}
    </span>
  );
});

export function rupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}
