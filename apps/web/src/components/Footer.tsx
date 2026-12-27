import Link from 'next/link';

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: 20, textTransform: 'uppercase' }}>Twiggy Genie</strong>
          <div style={{ opacity: 0.8 }}>Tell me the craving. I&apos;ll find the meal.</div>
        </div>
        <nav aria-label="Footer">
          <Link href="/discover">Discover</Link>
          <Link href="/orders">Orders</Link>
          <Link href="/chat">Chat</Link>
          <Link href="/credits">Credits</Link>
        </nav>
      </div>
    </footer>
  );
}
