import { dishConfig, dishSlug } from '../lib/dishConfig';

/**
 * Original flat-comic dish illustration (SVG) for each base dish.
 * One asset set per base dish name; variants reuse it with a badge.
 * Illustration only: parts are abstract shapes and never show named allergens.
 */
export function DishArt({ name, className, style }: { name: string; className?: string; style?: React.CSSProperties }) {
  const cfg = dishConfig(name);
  const slug = dishSlug(name);
  return (
    <span className={['dish-art', className ?? ''].filter(Boolean).join(' ')} style={style} data-dish={slug} aria-hidden="true">
      <svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#080808" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
        <ellipse cx="60" cy="106" rx="38" ry="7" fill="#080808" opacity="0.16" stroke="none" />
        <DishShape animation={cfg.animation} accent={cfg.accent} />
      </svg>
    </span>
  );
}

function DishShape({ animation, accent }: { animation: string; accent: string }) {
  const a = accent;
  switch (animation) {
    case 'pan-sizzle':
      return (
        <>
          <ellipse cx="60" cy="70" rx="44" ry="24" fill="#080808" opacity="0.9" />
          <ellipse cx="60" cy="66" rx="44" ry="24" fill="#FFBF32" />
          <ellipse cx="60" cy="64" rx="34" ry="16" fill="#FFF6E5" />
          <path d="M34 58c10-14 38-14 52 2-6 12-44 14-52-2z" fill={a} />
          <circle cx="52" cy="60" r="4" fill="#FFF6E5" />
          <circle cx="68" cy="62" r="3" fill="#FFBF32" />
          <path d="M74 62l18 8" strokeWidth="5" />
          <path d="M44 36c3-4 3-8 0-12M60 34c3-4 3-8 0-12M76 36c3-4 3-8 0-12" strokeWidth="2.5" opacity="0.5" />
        </>
      );
    case 'steamer':
      return (
        <>
          <ellipse cx="60" cy="94" rx="42" ry="10" fill={a} />
          <path d="M18 60h84v22c0 8-19 14-42 14s-42-6-42-14V60z" fill="#FFF6E5" />
          <ellipse cx="60" cy="60" rx="42" ry="11" fill="#FFBF32" />
          <ellipse cx="42" cy="58" rx="12" ry="7" fill="#FFF6E5" />
          <ellipse cx="64" cy="55" rx="12" ry="7" fill="#FFF6E5" />
          <ellipse cx="78" cy="61" rx="11" ry="6" fill="#FFF6E5" />
          <path d="M28 40c4-5 4-10 0-15M60 36c4-5 4-10 0-15M90 40c4-5 4-10 0-15" strokeWidth="2.5" opacity="0.5" />
        </>
      );
    case 'handi-build':
      return (
        <>
          <path d="M22 62c0 26 16 38 38 38s38-12 38-38H22z" fill="#080808" />
          <path d="M27 62h66c-2 20-14 32-33 32S29 82 27 62z" fill={a} />
          <ellipse cx="60" cy="62" rx="39" ry="10" fill="#FFBF32" />
          <ellipse cx="60" cy="58" rx="30" ry="8" fill="#FFF6E5" />
          <circle cx="48" cy="57" r="4" fill={a} />
          <circle cx="64" cy="55" r="4" fill="#FFBF32" />
          <circle cx="74" cy="59" r="3" fill={a} />
          <path d="M44 32c4-5 4-10 0-15M60 28c4-5 4-10 0-15M76 32c4-5 4-10 0-15" strokeWidth="2.5" opacity="0.5" />
          <path d="M14 58h10M96 58h10" strokeWidth="5" />
        </>
      );
    case 'wok-toss':
      return (
        <>
          <path d="M16 62c4 24 24 36 46 34 20-2 36-14 44-34H16z" fill="#080808" />
          <path d="M22 62c6 18 22 28 40 26 17-2 31-11 38-26H22z" fill="#FFF6E5" />
          <path d="M30 70c14 10 44 10 58-2" stroke={a} strokeWidth="7" />
          <circle cx="48" cy="46" r="6" fill="#FFBF32" />
          <circle cx="68" cy="40" r="5" fill={a} />
          <circle cx="80" cy="52" r="4" fill="#7B3FE4" stroke="none" />
          <path d="M86 68l18 6" strokeWidth="5" />
          <path d="M58 16c-6 8 4 10-2 18M76 20c6 6-2 10 4 16" strokeWidth="2.5" opacity="0.5" />
        </>
      );
    case 'kadai-pour':
      return (
        <>
          <path d="M20 64c2 22 18 34 40 34s38-12 40-34H20z" fill="#080808" />
          <path d="M25 64h70c-3 17-16 28-35 28S28 81 25 64z" fill={a} />
          <ellipse cx="60" cy="64" rx="35" ry="9" fill="#FFF6E5" />
          <path d="M36 62c8-6 18-6 26 0 8-6 18-5 24 1-6 7-42 8-50-1z" fill={a} opacity="0.8" />
          <circle cx="50" cy="58" r="4" fill="#FFBF32" />
          <circle cx="70" cy="58" r="4" fill="#FFF6E5" />
          <path d="M10 60h12M98 60h12" strokeWidth="5" />
          <path d="M46 34c4-5 4-10 0-15M62 30c4-5 4-10 0-15M78 34c4-5 4-10 0-15" strokeWidth="2.5" opacity="0.5" />
        </>
      );
    case 'sizzling-pan':
      return (
        <>
          <ellipse cx="56" cy="68" rx="42" ry="22" fill="#080808" />
          <ellipse cx="56" cy="65" rx="42" ry="22" fill={a} />
          <ellipse cx="56" cy="63" rx="30" ry="14" fill="#FFF6E5" />
          <path d="M38 60c8-6 16 4 24-1 6-4 12-2 16 3-5 8-34 8-40-2z" fill="#FFBF32" />
          <circle cx="50" cy="60" r="4" fill="#7B3FE4" stroke="none" />
          <path d="M86 62l26 8" strokeWidth="6" />
          <path d="M40 34c3-4 3-8 0-12M58 30c3-4 3-8 0-12M74 36c3-4 3-8 0-12" strokeWidth="2.5" opacity="0.5" />
        </>
      );
    case 'stacked-plate':
      return (
        <>
          <ellipse cx="60" cy="94" rx="46" ry="12" fill="#080808" />
          <ellipse cx="60" cy="91" rx="46" ry="12" fill="#FFF6E5" />
          <ellipse cx="60" cy="86" rx="34" ry="9" fill="#FFBF32" />
          <ellipse cx="40" cy="76" rx="16" ry="10" fill={a} />
          <ellipse cx="40" cy="74" rx="10" ry="5" fill="#FFF6E5" />
          <ellipse cx="80" cy="78" rx="15" ry="9" fill="#FFBF32" />
          <ellipse cx="80" cy="76" rx="9" ry="5" fill={a} />
          <ellipse cx="60" cy="70" rx="14" ry="8" fill="#7B3FE4" />
          <ellipse cx="60" cy="68" rx="8" ry="4" fill="#FFF6E5" />
        </>
      );
    case 'stacked-roll':
      return (
        <>
          <path d="M22 80c0-12 10-22 26-22h32c8 0 14 6 14 14s-6 14-14 14H44c-12 0-22-2-22-6z" fill={a} />
          <path d="M24 76c10-8 28-12 46-10 10 1 18 5 22 8-8 6-28 9-48 8-10 0-17-3-20-6z" fill="#FFF6E5" />
          <path d="M48 60c4 8 4 18 0 26M72 58c4 8 4 20 0 28" strokeWidth="2.5" opacity="0.6" />
          <path d="M88 62c0-10 10-16 18-12-2 8-8 14-14 14" fill="#FFBF32" />
        </>
      );
    case 'chaat-toss':
      return (
        <>
          <path d="M22 62c0 26 16 38 38 38s38-12 38-38H22z" fill="#080808" />
          <path d="M27 62h66c-2 20-14 32-33 32S29 82 27 62z" fill={a} />
          <ellipse cx="60" cy="62" rx="38" ry="10" fill="#FFBF32" />
          <circle cx="44" cy="60" r="5" fill="#FFF6E5" />
          <circle cx="58" cy="56" r="5" fill="#7B3FE4" stroke="none" />
          <circle cx="74" cy="59" r="5" fill="#FFF6E5" />
          <circle cx="52" cy="66" r="3.5" fill="#FFBF32" />
          <circle cx="68" cy="67" r="3.5" fill="#F32920" />
          <path d="M30 44l10 6M90 44l-10 6M60 34v10" strokeWidth="2.5" opacity="0.6" />
        </>
      );
    case 'salad-toss':
      return (
        <>
          <path d="M18 58h84c-4 28-20 42-42 42S22 86 18 58z" fill="#FFF6E5" />
          <path d="M24 58h72c-5 21-18 33-36 33S29 79 24 58z" fill="#FFBF32" opacity="0.55" />
          <path d="M30 54c6-14 22-18 32-10 8-10 24-8 28 6-6 8-54 10-60 4z" fill="#3fa34d" />
          <circle cx="42" cy="54" r="5" fill="#F32920" />
          <circle cx="62" cy="48" r="5" fill="#FFF6E5" />
          <circle cx="78" cy="54" r="5" fill={a} />
          <path d="M58 30c8-4 14-2 20 2" strokeWidth="2.5" opacity="0.5" />
        </>
      );
    case 'drizzle':
      return (
        <>
          <ellipse cx="60" cy="96" rx="42" ry="11" fill="#080808" />
          <ellipse cx="60" cy="92" rx="42" ry="11" fill="#FFF6E5" />
          <ellipse cx="44" cy="84" rx="14" ry="9" fill={a} />
          <ellipse cx="70" cy="84" rx="14" ry="9" fill="#FFBF32" />
          <ellipse cx="57" cy="74" rx="13" ry="8" fill="#FFF6E5" />
          <path d="M58 18c2 16-4 24 0 38 4-12 0-22 4-38z" fill="#7B3FE4" stroke="none" opacity="0.8" />
          <circle cx="60" cy="62" r="3" fill="#7B3FE4" stroke="none" />
          <path d="M74 24l6-6 6 6-6 6z" fill="#FFBF32" />
        </>
      );
    default:
      return (
        <>
          <rect x="26" y="62" width="68" height="28" rx="8" fill={a} />
          <rect x="38" y="40" width="44" height="22" rx="8" fill="#FFBF32" />
          <rect x="32" y="80" width="56" height="16" rx="8" fill="#FFF6E5" />
          <circle cx="44" cy="60" r="5" fill="#FFF6E5" />
          <circle cx="70" cy="50" r="5" fill="#7B3FE4" stroke="none" />
        </>
      );
  }
}
