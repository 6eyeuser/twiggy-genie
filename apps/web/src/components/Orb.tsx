'use client';

import { useEffect, useRef } from 'react';

interface OrbProps {
  id?: string;
  size?: number;
  mood?: 'idle' | 'thinking' | 'success' | 'error' | 'listening';
  staticSize?: boolean;
  className?: string;
}

export function Orb({ id, size = 160, mood = 'idle', staticSize = false }: OrbProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove('orb-idle','orb-thinking','orb-success','orb-error','orb-listening');
    // force reflow
    void el.offsetWidth;
    el.classList.add(`orb-${mood}`);
  }, [mood]);

  const core = staticSize ? (
    <div className="orb-core orb-core-static" />
  ) : (
    <div className="orb-core" />
  );

  return (
    <div
      id={id}
      ref={ref}
      className={`orb orb-${mood}`}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <div className="orb-ring orb-ring-outer" />
      <div className="orb-ring orb-ring-inner" />
      {core}
      <div className="orb-highlight" />
    </div>
  );
}
