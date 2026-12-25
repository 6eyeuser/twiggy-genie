import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Nav } from '../components/Nav';
import { Orb } from '../components/Orb';

export const metadata: Metadata = {
  title: 'Twiggy Genie',
  description: 'Order food through an AI assistant that keeps your diet and allergies safe.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#120804',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <main>{children}</main>
        <Orb id="top-orb" size={160} mood="idle" />
      </body>
    </html>
  );
}
