'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/me')
      .then((r) => (alive ? setAuthed(r.ok) : undefined))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [pathname]);

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  return (
    <header className="topbar">
      <Link href={authed ? '/chat' : '/login'} className="brand" aria-label="Twiggy Genie home">
        <span className="dot" /> Twiggy Genie
      </Link>
      <nav className="nav">
        {authed ? (
          <>
            <Link href="/chat">Chat</Link>
            <Link href="/profile">Profile</Link>
            <Link href="/tokens">API tokens</Link>
            <button className="ghost" onClick={logout} style={{ minHeight: 36, padding: '6px 10px' }}>
              Log out
            </button>
          </>
        ) : (
          <>
            <Link href="/login">Log in</Link>
            <Link href="/signup">Sign up</Link>
          </>
        )}
      </nav>
    </header>
  );
}
