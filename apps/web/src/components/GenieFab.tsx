'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Genie } from './Genie';

/** Floating Genie button on pages other than auth and chat. */
export function GenieFab() {
  const pathname = usePathname();
  if (pathname === '/chat' || pathname === '/login' || pathname === '/signup' || pathname === '/styleguide') return null;
  return (
    <Link href="/chat" className="genie-fab" aria-label="Ask Genie about food">
      <Genie pose="waving" size={44} />
    </Link>
  );
}
