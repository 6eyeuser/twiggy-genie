'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { href: '/discover', label: 'Discover', icon: '⌕' },
  { href: '/orders', label: 'Orders', icon: '▤' },
  { href: '/chat', label: 'Genie', icon: '✦' },
  { href: '/cart', label: 'Cart', icon: '▢' },
  { href: '/profile', label: 'You', icon: '◉' },
];

export function MobileNav() {
  const pathname = usePathname();
  if (pathname === '/login' || pathname === '/signup') return null;
  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {items.map((it) => (
        <Link key={it.href} href={it.href} aria-current={pathname === it.href || pathname.startsWith(`${it.href}/`) ? 'page' : undefined}>
          <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>{it.icon}</span>
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
