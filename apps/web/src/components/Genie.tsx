import type { CSSProperties } from 'react';

export type GeniePose = 'idle' | 'waving' | 'thinking' | 'happy' | 'sorry';

interface GenieProps {
  pose?: GeniePose;
  size?: number;
  className?: string;
  style?: CSSProperties;
  /** aria label; empty string marks the mascot decorative */
  label?: string;
}

/**
 * One original Genie mascot: violet body with yellow accents.
 * Poses: idle, waving, thinking, happy, sorry. Decorative by default (aria-hidden).
 */
export function Genie({ pose = 'idle', size = 64, className, style, label = '' }: GenieProps) {
  const m = pose === 'waving';
  return (
    <span
      className={['genie', `genie-${pose}`, className ?? ''].filter(Boolean).join(' ')}
      style={{ width: size, height: size, ...style }}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
    >
      <svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" fill="none">
        {/* shadow */}
        <ellipse cx="60" cy="110" rx="30" ry="6" fill="#080808" opacity="0.18" />
        <g className="genie-body">
          {/* tail / lamp smoke */}
          <path d="M60 96c-6 8-18 6-18 14 6 2 14 0 18-6 4 6 12 8 18 6 0-8-12-6-18-14z" fill="#5a2bb0" stroke="#080808" strokeWidth="3" strokeLinejoin="round" />
          {/* body */}
          <path d="M60 38c-18 0-28 13-28 30 0 14 10 26 28 26s28-12 28-26c0-17-10-30-28-30z" fill="#7B3FE4" stroke="#080808" strokeWidth="3.5" />
          {/* star on belly */}
          <path d="M60 58l4.5 9 10 1.4-7.2 7 1.7 10L60 80.5 51 85.4 52.7 75.4 45.5 68.4l10-1.4z" fill="#FFBF32" stroke="#080808" strokeWidth="2.5" strokeLinejoin="round" />
          {/* arms */}
          <g className="genie-arm-l">
            <path d="M34 66c-8 2-12 10-10 18 5 1 10-3 13-10" fill="#7B3FE4" stroke="#080808" strokeWidth="3.5" strokeLinejoin="round" />
          </g>
          <g className="genie-arm-r">
            {m ? (
              <path d="M86 66c8-4 10-16 6-22-6 1-9 5-10 12" fill="#7B3FE4" stroke="#080808" strokeWidth="3.5" strokeLinejoin="round" />
            ) : (
              <path d="M86 66c8 2 12 10 10 18-5 1-10-3-13-10" fill="#7B3FE4" stroke="#080808" strokeWidth="3.5" strokeLinejoin="round" />
            )}
          </g>
          {/* head */}
          <g className="genie-head">
            {/* headscarf / tuft */}
            <path d="M42 36c-4-12 5-22 18-22s22 10 18 22c-2 5-8 7-18 7s-16-2-18-7z" fill="#FFBF32" stroke="#080808" strokeWidth="3.5" strokeLinejoin="round" />
            <path d="M60 14c0-6 6-8 10-6-2 3-4 5-4 8" fill="#FFBF32" stroke="#080808" strokeWidth="3" strokeLinejoin="round" />
            {/* face */}
            <ellipse cx="60" cy="42" rx="20" ry="17" fill="#7B3FE4" stroke="#080808" strokeWidth="3.5" />
            {/* eyes */}
            {pose === 'thinking' ? (
              <>
                <circle cx="53" cy="40" r="2.6" fill="#080808" />
                <circle cx="67" cy="38" r="2.6" fill="#080808" />
                <path d="M73 30l6-3M73 34l7 1" stroke="#080808" strokeWidth="2.5" strokeLinecap="round" />
              </>
            ) : pose === 'happy' ? (
              <>
                <path d="M49 41c1.5-3 5-3 6.5 0M64.5 41c1.5-3 5-3 6.5 0" stroke="#080808" strokeWidth="3" strokeLinecap="round" />
              </>
            ) : pose === 'sorry' ? (
              <>
                <circle cx="53" cy="42" r="2.6" fill="#080808" />
                <circle cx="67" cy="42" r="2.6" fill="#080808" />
                <path d="M72 28c3 1 5 3 5 6" stroke="#080808" strokeWidth="2.5" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="53" cy="40" r="3" fill="#080808" />
                <circle cx="67" cy="40" r="3" fill="#080808" />
                <circle cx="54" cy="39" r="1" fill="#FFF6E5" />
                <circle cx="68" cy="39" r="1" fill="#FFF6E5" />
              </>
            )}
            {/* cheeks */}
            <circle cx="46" cy="47" r="2.4" fill="#FF7AB6" />
            <circle cx="74" cy="47" r="2.4" fill="#FF7AB6" />
            {/* mouth */}
            {pose === 'sorry' ? (
              <path d="M55 51c3-3 7-3 10 0" stroke="#080808" strokeWidth="2.5" strokeLinecap="round" />
            ) : pose === 'thinking' ? (
              <path d="M55 50h10" stroke="#080808" strokeWidth="2.5" strokeLinecap="round" />
            ) : (
              <path d="M53 48c2 5 12 5 14 0" stroke="#080808" strokeWidth="2.5" strokeLinecap="round" />
            )}
          </g>
        </g>
      </svg>
    </span>
  );
}
