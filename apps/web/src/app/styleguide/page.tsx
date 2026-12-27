import { notFound } from 'next/navigation';
import { Genie } from '../../components/Genie';
import { DishArt } from '../../components/DishArt';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { VegMark } from '../../components/VegMark';
import { SpiceMeter } from '../../components/SpiceMeter';
import { OrderStepper, Sticker, Ticker } from '../../components/Kit';
import { BASE_DISHES } from '../../lib/dishConfig';

export const metadata = { title: 'Styleguide — Twiggy Genie' };

const COLOURS = [
  { name: 'paper', hex: '#FFF6E5', use: 'Page background' },
  { name: 'ink', hex: '#080808', use: 'Text, borders, shadows' },
  { name: 'red', hex: '#F32920', use: 'Danger, cancel, prices' },
  { name: 'yellow', hex: '#FFBF32', use: 'Hero, buttons, stickers' },
  { name: 'violet', hex: '#7B3FE4', use: 'Genie, book cover, focus' },
  { name: 'pink', hex: '#FF7AB6', use: 'Accents, highlights' },
  { name: 'white', hex: '#FFFFFF', use: 'Cards' },
];

export default function StyleguidePage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <div className="container page stack" style={{ gap: 40 }}>
      <div>
        <span className="eyebrow">Dev only</span>
        <h1 className="page-title">Styleguide</h1>
        <p className="page-sub">Every token and component of the funky comic food festival design system. Not linked from the app.</p>
      </div>

      <Ticker items={['Twiggy Genie', 'Style guide', 'Funky comic food festival']} />

      <section className="stack">
        <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Colour</h2>
        <div className="grid-3">
          {COLOURS.map((c) => (
            <div key={c.name} className="card" style={{ padding: 12 }}>
              <div style={{ height: 72, background: c.hex, border: 'var(--bw)', borderRadius: 10 }} />
              <strong style={{ display: 'block', marginTop: 8 }}>{c.name} · {c.hex}</strong>
              <span className="small muted">{c.use}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="stack">
        <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Typography (Anton + Archivo)</h2>
        <div className="card stack">
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 64, lineHeight: 1 }}>64 Headline</div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 40, lineHeight: 1 }}>40 Headline</div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, lineHeight: 1 }}>28 Headline</div>
          <p style={{ fontSize: 20, margin: 0 }}>20 Archivo body — Tell me the craving, I&apos;ll find the meal.</p>
          <p style={{ fontSize: 16, margin: 0 }}>16 Archivo body — Genie checks your diet and allergies on every dish.</p>
          <p style={{ fontSize: 14, margin: 0 }}>14 Archivo caption — ₹249 · ★ 4.5 · 30 min</p>
          <p style={{ fontSize: 12, margin: 0 }}>12 Archivo label — tiny helper text</p>
        </div>
      </section>

      <section className="stack">
        <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Buttons</h2>
        <div className="card row" style={{ gap: 12 }}>
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="ghost">Ghost</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
        </div>
      </section>

      <section className="stack">
        <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Chips, stickers, badges</h2>
        <div className="card row" style={{ gap: 10 }}>
          <Chip>Idle chip</Chip>
          <Chip active>Active chip</Chip>
          <Chip tone="yellow" active>Safe only</Chip>
          <Chip tone="danger" active>peanut</Chip>
          <Chip tone="danger">egg</Chip>
          <Sticker>Open</Sticker>
          <Sticker tone="red">Hot</Sticker>
          <Sticker tone="violet">On the way</Sticker>
          <Sticker tone="closed">Closed</Sticker>
          <VegMark type="veg" size={22} />
          <VegMark type="egg" size={22} />
          <VegMark type="nonveg" size={22} />
          <SpiceMeter level={4} showLabel />
        </div>
      </section>

      <section className="stack">
        <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>form fields, notices, skeleton</h2>
        <div className="two-col">
          <div className="card stack">
            <div className="field">
              <label htmlFor="sg-email">Email</label>
              <input id="sg-email" placeholder="you@example.com" />
            </div>
            <div className="field">
              <label htmlFor="sg-select">Select</label>
              <select id="sg-select"><option>Delhi</option><option>Mumbai</option></select>
            </div>
          </div>
          <div className="stack">
            <div className="notice">Neutral notice</div>
            <div className="notice notice-warn">Warning notice</div>
            <div className="notice notice-danger">Danger notice</div>
            <div className="skeleton" style={{ height: 18, width: '80%' }} />
            <div className="skeleton" style={{ height: 18, width: '55%' }} />
          </div>
        </div>
      </section>

      <section className="stack">
        <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Genie mascot poses</h2>
        <div className="card row" style={{ gap: 24, justifyContent: 'space-around', flexWrap: 'wrap' }}>
          {(['idle', 'waving', 'thinking', 'happy', 'sorry'] as const).map((p) => (
            <div key={p} className="stack-sm" style={{ alignItems: 'center' }}>
              <Genie pose={p} size={110} />
              <strong>{p}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="stack">
        <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Order stepper</h2>
        <div className="card stack">
          <OrderStepper status="PREPARING" />
          <OrderStepper status="DELIVERED" />
          <OrderStepper status="CANCELLED" />
        </div>
      </section>

      <section className="stack">
        <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Dish art ({Object.keys(BASE_DISHES).length} base dishes)</h2>
        <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 12 }}>
          {Object.keys(BASE_DISHES).map((name) => (
            <div key={name} className="stack-sm" style={{ alignItems: 'center', textAlign: 'center' }}>
              <div style={{ width: 96, height: 96, background: 'var(--yellow)', border: '2px solid var(--ink)', borderRadius: 12, padding: 6 }}>
                <DishArt name={name} />
              </div>
              <span className="small" style={{ fontWeight: 700, lineHeight: 1.2 }}>{name}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
