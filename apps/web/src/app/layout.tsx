import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Nav } from '../components/Nav';
import { getServerCartCount, getServerMe } from '../lib/server-auth';

export const metadata: Metadata = {
  title: 'Twiggy Genie',
  description: 'Order food through an AI assistant that keeps your diet and allergies safe.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#FFBF32',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Auth is resolved on the server once per request: one header state, no flicker.
  const [me, cartCount] = await Promise.all([getServerMe(), getServerCartCount()]);
  return (
    <html lang="en">
      <body>
        <Nav user={me ? { name: me.user.name, email: me.user.email } : null} cartCount={cartCount} />
        <main>{children}</main>
      </body>
    </html>
  );
}
