import Link from 'next/link';
import { Genie } from '../../components/Genie';

export const metadata = { title: 'Credits & assets — Twiggy Genie' };

export default function CreditsPage() {
  return (
    <div className="container page stack" style={{ maxWidth: 820 }}>
      <div className="row" style={{ gap: 12, alignItems: 'center' }}>
        <Genie pose="happy" size={72} />
        <div>
          <h1 className="page-title" style={{ fontSize: 'var(--ts-4)' }}>Credits & assets</h1>
          <p className="page-sub" style={{ margin: 0 }}>Where every picture, dish and font comes from.</p>
        </div>
      </div>

      <section className="card stack">
        <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Dish art</h2>
        <p style={{ margin: 0 }}>
          Every dish picture in the app is an original vector illustration drawn in code (<code>DishArt.tsx</code>) from the shared config in{' '}
          <code>dishConfig.ts</code>. There are 46 base dishes. Variants (Regular, Large, Special, Combo) share the base illustration and show a badge.
        </p>
        <p style={{ margin: 0 }}>
          The illustrations are art, not photographs. Each dish page says <strong>&quot;Representative illustration&quot;</strong> so nobody mistakes it for the food they will get.
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          No stock photos, no generated photos and no third-party images are used in the app.
        </p>
      </section>

      <section className="card stack">
        <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Fonts</h2>
        <p style={{ margin: 0 }}>
          <strong>Anton</strong> (headlines) and <strong>Archivo</strong> (UI text), both under the SIL Open Font License, served locally through Fontsource packages.
        </p>
      </section>

      <section className="card stack">
        <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Weather & time</h2>
        <p style={{ margin: 0 }}>
          Suggestions on the Discover page use Open-Meteo&apos;s free forecast API ({'<'}https://open-meteo.com{'>'}), with no key. Time of day is computed in Asia/Kolkata.
        </p>
      </section>

      <section className="card stack">
        <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Data</h2>
        <p style={{ margin: 0 }}>
          Restaurants, menus, prices and ratings in the demo dataset are sample data for the project. They are not live listings.
        </p>
      </section>

      <div>
        <Link href="/discover" className="btn btn-primary">Back to Discover</Link>
      </div>
    </div>
  );
}
