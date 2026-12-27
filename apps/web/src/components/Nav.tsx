'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';

interface NavUser {
  name: string;
  email: string;
}

export function Nav({ user, cartCount }: { user: NavUser | null; cartCount: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  if (pathname === '/login' || pathname === '/signup') return null;

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    router.push('/login');
    router.refresh();
  };

  return (
    <header className="topbar">
      <Link href={user ? '/discover' : '/login'} className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <span>Twiggy Genie</span>
      </Link>
      {user ? (
        <>
          <nav className="nav" aria-label="Main">
            <Link href="/discover" className="nav-link">Discover</Link>
            <Link href="/orders" className="nav-link">Orders</Link>
            <Link href="/chat" className="nav-link">Chat</Link>
            <Link href="/cart" className="nav-link">
              Cart{cartCount > 0 ? <span className="nav-count">{cartCount}</span> : null}
            </Link>
          </nav>
          <div className="nav-user">
            <button type="button" className="nav-avatar" onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen} aria-haspopup="menu" aria-label="Account menu">
              {user.name.slice(0, 1).toUpperCase()}
            </button>
            {menuOpen && (
              <div className="nav-menu" role="menu">
                <div className="nav-menu-name">{user.name}</div>
                <div className="nav-menu-email">{user.email}</div>
                <Link href="/profile" role="menuitem" onClick={() => setMenuOpen(false)}>Profile</Link>
                <Link href="/tokens" role="menuitem" onClick={() => setMenuOpen(false)}>API tokens</Link>
                <button type="button" role="menuitem" onClick={logout}>Log out</button>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="nav">
          <Link href="/login" className="nav-link">Log in</Link>
          <Link href="/signup" className="nav-link nav-strong">Sign up</Link>
        </div>
      )}
    </header>
  );
}
