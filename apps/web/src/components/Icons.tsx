import type { SVGAttributes } from 'react';

type IconName = 'close' | 'check' | 'chevron-down' | 'chevron-up' | 'menu' | 'user' | 'settings' | 'bag' | 'map-pin' | 'clock' | 'leaf' | 'fire' | 'copy' | 'copy-check';

interface IconProps extends Omit<SVGAttributes<SVGElement>, 'ref'> {
  name: IconName;
  size?: number;
}

const paths: Record<IconName, string> = {
  close: 'M16 4.27L14.12 1.47 8.27 7.35 2.45 1.54 0.64 3.36 6.5 9.21 1.64 13.1 3.53 15.47 9.38 9.62 15.23 15.47 14 2.47z',
  check: 'M3 11.5 6.5 14l8-8a1.8 1.8 0 0 1 2.5-.5L21 10l-6-5.5-1.5 1.5a1.8 1.8 0 0 0-.5 2.5L14 17l-2.5 1.5z',
  'chevron-down': 'M5.5 13.5 10 18l5-5-5-5z',
  'chevron-up': 'M5.5 4.5 10 9l5-5-5-5z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  user: 'M12 12c2.5 0 4.5-2 4.5-4.5S14.5 3 12 3s-4.5 2-4.5 4.5S9.5 12 12 12zm0 6.5c-3.7 0-6.7-2.9-6.7-6.5S8.3 1.5 12 1.5s6.7 2.9 6.7 6.5S15.7 18.5 12 18.5z',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  bag: 'M7 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm9-9.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm2.5-6l4-4a1 1 0 0 0-1.4-1.4L18 5.1 13.1 10l4 4a1 1 0 0 0 1.4 0l4-4a1 1 0 0 0 0-1.4L19 5.1l-4 4a1 1 0 0 0 .14 1.5L23 11a1 1 0 0 0 1 0l2-2a1 1 0 0 0-.5-1.3L22 7.7 16.1 13.7 7.3 5.8a1 1 0 0 0-1.4 1.4L2.9 10l4 4a1 1 0 0 0 1.4 0z',
  'map-pin': 'M12 5c-3.9 0-7 3.1-7 7 0 5.2 7 13 7 13s7-7.8 7-13c0-4-3.1-6.5-7-6.5zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  clock: 'M12 11a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm0 4a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 1a5 5 0 1 1 0-10 5 5 0 0 1 0 10z',
  leaf: 'M12 5c-2.5 4-7 7.5-7 11 0 2.5 2 4.5 4.5 5.5.5 3 3 5.5 7 5.5 0-3.3-2.5-6-4.5-7-.5-2.5 0-4.5 2.5-5.5 2-1 3.5-2 3.5-2z',
  fire: 'M12 20c-4 0-7-2.1-7-5.5 0-2 1-3.6 2.5-4.7.5-2.5 2-4.5 4-5.3 1-2 2.5-3.7 4.5-4.3 2-2.5 4-4 6-4.5 0 3.2 2.1 5.5 7 5.5 0 3.2-2.1 5.5-7 5.5z',
  copy: 'M5 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8.5 3a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm3.5 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm5 3H5V13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3z',
  'copy-check': 'M5 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8.5 3a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm3.5 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm5 3H5V13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3zm2-5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
};

export function Icon({ name, size = 20, ...rest }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      <path d={paths[name] ?? ''} />
    </svg>
  );
}

export const iconNames: IconName[] = [
  'close',
  'check',
  'chevron-down',
  'chevron-up',
  'menu',
  'user',
  'settings',
  'bag',
  'map-pin',
  'clock',
  'leaf',
  'fire',
  'copy',
  'copy-check',
];
