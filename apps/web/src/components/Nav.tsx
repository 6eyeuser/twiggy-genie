'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Orb } from './Orb';

export function Nav() {
  const pathname = usePathname();

  const isAuthPage = pathname === '/login' || pathname === '/signup';

  if (isAuthPage) {
    return null;
  }

  return (
    <header className="topbar">
      <div className="brand">
        <Orb size={18} mood="idle" staticSize />
        <span>Twiggy Genie</span>
      </div>
      <nav className="nav">
        <Link href="/chat" className="nav-btn">Chat</Link>
        <Link href="/profile" className="nav-btn">Profile</Link>
        <Link href="/tokens" className="nav-btn">API tokens</Link>
      </nav>
      <div className="nav">
        <Link href="/login" className="nav-btn">Log in</Link>
        <Link href="/signup" className="nav-btn" style={{ color: 'var(--accent)' }}>Sign up</Link>
      </div>
    </header>
  );
}
