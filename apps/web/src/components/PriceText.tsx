import { memo } from 'react';

interface PriceTextProps {
  paise: number;
  className?: string;
  weight?: number;
}

export const PriceText = memo(function PriceText({ paise, className, weight }: PriceTextProps) {
  const rupees = paise / 100;
  return (
    <span
      className={['price-text', className ?? ''].filter(Boolean).join(' ')}
      style={{ fontWeight: weight ?? 600 }}
    >
      ₹{rupees.toLocaleString('en-IN')}
    </span>
  );
});
