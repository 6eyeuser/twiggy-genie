import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  tone?: 'white' | 'paper' | 'yellow' | 'violet';
  flat?: boolean;
}

export function Card({ children, className, tone = 'white', flat, ...rest }: CardProps) {
  const cls = ['card', tone !== 'white' ? `card-${tone}` : '', flat ? 'card-flat' : '', className ?? ''].filter(Boolean).join(' ');
  return (
    <div className={cls} {...rest}>
      {children}
    </div>
  );
}
