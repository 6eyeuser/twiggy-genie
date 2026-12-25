'use client';

import { useEffect, useState } from 'react';

interface ToastProps {
  message: string;
  type?: 'ok' | 'warn' | 'danger';
  onClose: () => void;
}

export function Toast({ message, type = 'ok', onClose }: ToastProps) {
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setClosing(true), 3000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (closing) {
      const t = setTimeout(onClose, 200);
      return () => clearTimeout(t);
    }
  }, [closing]);

  const cls = ['toast', `toast-${type}`, closing ? 'toast-closing' : ''].filter(Boolean).join(' ');

  return (
    <div className={cls} role="status" aria-live="polite">
      {message}
      <button type="button" className="toast-dismiss" onClick={onClose} aria-label="Dismiss">×</button>
    </div>
  );
}

let nextId = 0;
export function useToastId() {
  return ++nextId;
}
