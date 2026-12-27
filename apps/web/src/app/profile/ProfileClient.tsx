'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PageHead, ToastHost, useToasts } from '../../components/Kit';
import { Genie } from '../../components/Genie';
import { ErrorState } from '../../components/EmptyState';
import { Skeleton } from '../../components/Skeleton';
import { ALLERGENS } from '../../lib/types';

const DIETS = [
  { v: 'veg', l: 'Vegetarian', d: 'No egg, no meat.' },
  { v: 'nonveg', l: 'Non-veg', d: 'Everything is allowed.' },
  { v: 'eggetarian', l: 'Eggetarian', d: 'Veg and egg dishes.' },
  { v: 'jain', l: 'Jain', d: 'Veg and Jain-friendly only.' },
];

export function ProfileClient({ welcome }: { welcome?: boolean }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [cities, setCities] = useState<string[]>(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']);
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const { toasts, push } = useToasts();

  useEffect(() => {
    (async () => {
      try {
        const [meRes, cityRes] = await Promise.all([fetch('/api/me'), fetch('/api/cities')]);
        if (meRes.status === 401) return;
        const me = await meRes.json().catch(() => ({}));
        if (!meRes.ok) {
          setError(me?.error?.message || 'Could not load your profile.');
          return;
        }
        const p = me.profile;
        setName(me.user?.name ?? '');
        setEmail(me.user?.email ?? '');
        setAddress(p.address ?? '');
        setCity(p.city ?? 'Delhi');
        setDiet(p.diet ?? 'veg');
        setAllergens(p.allergens ?? []);
        setBudget(p.default_budget != null ? String(p.default_budget) : '');
        if (cityRes.ok) {
          const c = await cityRes.json().catch(() => null);
          if (Array.isArray(c?.cities) && c.cities.length) setCities(c.cities);
        }
      } catch {
        setError('Cannot reach the server. Try again.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const mark = () => setDirty(true);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    let budgetNum: number | null = null;
    if (budget.trim() !== '') {
      budgetNum = Number(budget);
      if (!Number.isFinite(budgetNum) || budgetNum <= 0) {
        setError('Budget must be a positive number in rupees.');
        return;
      }
      budgetNum = Math.round(budgetNum);
    }
    if (!city.trim()) {
      setError('Choose your city.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/me', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: address.trim(), city: city.trim(), diet, allergens, default_budget: budgetNum }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not save the profile.');
        return;
      }
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
      push('Profile saved. Genie uses it right away.');
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="container page">
        <Skeleton width="40%" height={40} />
        <div style={{ height: 20 }} />
        <Skeleton height={300} />
      </div>
    );
  }
  if (error && !email) {
    return (
      <div className="container page">
        <ErrorState message={error} onRetry={() => location.reload()} />
      </div>
    );
  }

  return (
    <div className="container page">
      <PageHead eyebrow="Saved on the server" title="Your profile" sub="Genie reads these rules from the server on every turn. The model never edits them." />
      {welcome && (
        <div className="notice notice-warn" role="status" style={{ marginBottom: 16 }}>
          Account created, but the profile could not be saved. Check the fields and save again.
        </div>
      )}
      <form onSubmit={save} className="profile-grid" noValidate>
        <div className="stack">
          <section className="card stack" aria-label="About you">
            <h2 className="card-title">About you</h2>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="p-name">Name</label>
                <input id="p-name" value={name} readOnly aria-readonly="true" />
              </div>
              <div className="field">
                <label htmlFor="p-email">Email</label>
                <input id="p-email" value={email} readOnly aria-readonly="true" />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="p-city">City</label>
                <select
                  id="p-city"
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    mark();
                  }}
                >
                  {cities.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="p-address">Delivery address</label>
                <input
                  id="p-address"
                  value={address}
                  maxLength={300}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    mark();
                  }}
                  placeholder="Flat, street, area"
                />
              </div>
            </div>
          </section>

          <section className="card stack" aria-label="Diet">
            <h2 className="card-title">Diet</h2>
            <div className="choice-grid" role="radiogroup" aria-label="Diet">
              {DIETS.map((d) => (
                <button
                  key={d.v}
                  type="button"
                  role="radio"
                  aria-checked={diet === d.v}
                  className={`choice-card ${diet === d.v ? 'choice-on' : ''}`}
                  onClick={() => {
                    setDiet(d.v);
                    mark();
                  }}
                >
                  <strong>{d.l}</strong>
                  <span className="small muted">{d.d}</span>
                </button>
              ))}
            </div>
            <p className="field-hint" style={{ margin: 0 }}>Changing your diet changes which dishes Genie can add for you.</p>
          </section>

          <section className="card stack" aria-label="Allergies">
            <h2 className="card-title">Allergies</h2>
            <p className="small" style={{ margin: 0 }}>Dishes that contain any selected allergen are blocked before they can reach your cart.</p>
            <div className="row" role="group" aria-label="Allergens">
              {ALLERGENS.map((a) => {
                const on = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    className={`chip chip-danger ${on ? 'chip-on' : ''}`}
                    aria-pressed={on}
                    onClick={() => {
                      setAllergens((prev) => (on ? prev.filter((x) => x !== a) : [...prev, a]));
                      mark();
                    }}
                  >
                    {a.replace('_', ' ')} {on ? '✓' : '+'}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="card stack" aria-label="Budget">
            <h2 className="card-title">Default budget per order (₹)</h2>
            <div className="field" style={{ maxWidth: 260, margin: 0 }}>
              <label htmlFor="p-budget" className="sr-only">Default budget in rupees</label>
              <input
                id="p-budget"
                type="number"
                min={1}
                inputMode="numeric"
                value={budget}
                onChange={(e) => {
                  setBudget(e.target.value);
                  mark();
                }}
                placeholder="No limit"
              />
              <p className="field-hint">A soft warning. Genie asks before going over it.</p>
            </div>
          </section>
        </div>

        <aside className="profile-save">
          <div className="card card-yellow stack">
            <div className="row" style={{ gap: 10, alignItems: 'center' }}>
              <Genie pose={dirty ? 'thinking' : 'happy'} size={56} />
              <div>
                <strong>{dirty ? 'You have unsaved changes' : savedAt ? `Saved at ${savedAt}` : 'Profile is up to date'}</strong>
                <div className="small">{diet} · {allergens.length ? `${allergens.length} allergen${allergens.length === 1 ? '' : 's'} blocked` : 'no allergies'}</div>
              </div>
            </div>
            {error && <div className="notice notice-danger" role="alert">{error}</div>}
            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={saving || !dirty}>
              {saving ? 'Saving…' : dirty ? 'Save profile' : 'Saved ✓'}
            </button>
          </div>
          <div className="card stack" style={{ gap: 8 }}>
            <h2 className="card-title" style={{ fontSize: 'var(--ts-2)' }}>Account</h2>
            <Link href="/tokens" className="btn btn-secondary btn-block btn-sm">API tokens</Link>
            <Link href="/orders" className="btn btn-secondary btn-block btn-sm">Your orders</Link>
            <Link href="/chat" className="btn btn-primary btn-block btn-sm">Ask Genie</Link>
          </div>
        </aside>
      </form>
      <ToastHost toasts={toasts} />
    </div>
  );
}
