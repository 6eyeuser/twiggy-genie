'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/* ---------- PageTitle: same place and size on every page ---------- */
export function PageHead({ eyebrow, title, sub, action }: { eyebrow?: ReactNode; title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="page-head">
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <div className="row-between" style={{ alignItems: 'flex-end' }}>
        <h1 className="page-title">{title}</h1>
        {action}
      </div>
      {sub && <p className="page-sub">{sub}</p>}
    </div>
  );
}

/* ---------- Ticker ---------- */
export function Ticker({ items }: { items: string[] }) {
  const doubled = [...items, ...items];
  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker-track">
        {doubled.map((t, i) => (
          <span key={i}>★ {t}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Sticker ---------- */
export function Sticker({ children, tone = 'yellow', className }: { children: ReactNode; tone?: 'yellow' | 'red' | 'violet' | 'paper' | 'closed'; className?: string }) {
  return <span className={['sticker', tone !== 'yellow' ? `sticker-${tone}` : '', className ?? ''].filter(Boolean).join(' ')}>{children}</span>;
}

/* ---------- QuantityStepper ---------- */
export function QuantityStepper({
  value,
  onChange,
  min = 0,
  max = 99,
  label = 'Quantity',
  small,
  disabled,
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  label?: string;
  small?: boolean;
  disabled?: boolean;
}) {
  return (
    <span className={`stepper ${small ? 'stepper-sm' : ''}`} role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={disabled || value <= min} aria-label={`Decrease ${label}`}>
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={disabled || value >= max} aria-label={`Increase ${label}`}>
        +
      </button>
    </span>
  );
}

/* ---------- Modal ---------- */
export function Modal({
  open,
  onClose,
  title,
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, [href], input, select, textarea')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 className="card-title" style={{ margin: 0 }}>{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
        {actions && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>{actions}</div>}
      </div>
    </div>
  );
}

/* ---------- Toast ---------- */
export interface ToastMsg {
  id: number;
  text: string;
  tone?: 'default' | 'danger';
}
export function useToasts() {
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const push = (text: string, tone: 'default' | 'danger' = 'default') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  };
  return { toasts, push };
}
export function ToastHost({ toasts }: { toasts: ToastMsg[] }) {
  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone === 'danger' ? 'toast-danger' : ''}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ---------- OrderStepper ---------- */
const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;
const STEP_LABEL: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
};
export function OrderStepper({ status }: { status: string }) {
  if (status === 'CANCELLED') {
    return (
      <div className="order-stepper" aria-label="Order cancelled">
        <div className="order-step done"><span className="dot">✓</span><span>Placed</span></div>
        <div className="order-step cancelled"><span className="dot">✕</span><span>Cancelled</span></div>
      </div>
    );
  }
  const idx = STEPS.indexOf(status as (typeof STEPS)[number]);
  return (
    <div className="order-stepper" role="list" aria-label={`Order status: ${STEP_LABEL[status] ?? status}`}>
      {STEPS.map((s, i) => {
        const cls = i < idx ? 'done' : i === idx ? 'current' : '';
        return (
          <div key={s} className={`order-step ${cls}`} role="listitem" aria-current={i === idx ? 'step' : undefined}>
            <span className="dot">{i < idx ? '✓' : i + 1}</span>
            <span>{STEP_LABEL[s]}</span>
          </div>
        );
      })}
    </div>
  );
}
