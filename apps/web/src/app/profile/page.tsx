'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ALLERGENS, DIETS } from '../../lib/types';

interface Me {
  user: { id: string; email: string; name: string };
  profile: {
    address: string;
    city: string;
    diet: string;
    allergens: string[];
    default_budget: number | null;
  };
}

export default function ProfilePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [cities, setCities] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [diet, setDiet] = useState('nonveg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [welcome] = useState(() => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).has('welcome') : false));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [meRes, cityRes] = await Promise.all([fetch('/api/me'), fetch('/api/cities')]);
        if (meRes.status === 401) {
          window.location.href = '/login';
          return;
        }
        const data: Me = await meRes.json();
        const cityData = await cityRes.json().catch(() => ({ cities: [] }));
        if (!alive) return;
        setMe(data);
        setCities(cityData.cities ?? []);
        setName(data.user.name);
        setAddress(data.profile.address ?? '');
        setCity(data.profile.city ?? (cityData.cities?.[0] ?? 'Delhi'));
        setDiet(data.profile.diet ?? 'nonveg');
        setAllergens(data.profile.allergens ?? []);
        setBudget(data.profile.default_budget != null ? String(data.profile.default_budget) : '');
      } catch {
        if (alive) setError('Could not load your profile. Refresh the page to try again.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
    setSaved(false);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (!city.trim()) {
      setError('Choose your city.');
      return;
    }
    let budgetNum: number | null = null;
    if (budget.trim() !== '') {
      budgetNum = Number(budget);
      if (!Number.isFinite(budgetNum) || budgetNum <= 0) {
        setError('Default budget must be a positive number in rupees.');
        return;
      }
      budgetNum = Math.round(budgetNum);
    }
    setSaving(true);
    try {
      const res = await fetch('/api/me', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          address: address.trim(),
          city: city.trim(),
          diet,
          allergens,
          default_budget: budgetNum,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not save the profile.');
        return;
      }
      setSaved(true);
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="page">
        <div className="card empty">
          <span className="spinner" /> Loading your profile…
        </div>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="page">
        <div className="card stack">
          <div className="error">{error ?? 'Could not load your profile.'}</div>
          <Link href="/login">Go to login</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <form className="card stack" onSubmit={save}>
        <div>
          <h1 className="title">Your food profile</h1>
          <p className="muted" style={{ margin: 0 }}>
            Genie uses these rules on every search, menu and cart check. You can make them stricter in chat, never looser.
          </p>
        </div>
        {welcome && !saved && (
          <div className="notice">
            Account created. Choose your city and diet now, then go to <Link href="/chat">Chat</Link>. A delivery address helps the preview card.
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {saved && (
          <div className="notice" role="status">
            Profile saved. <Link href="/chat">Start chatting</Link>
          </div>
        )}

        <div className="row" style={{ gap: 12 }}>
          <div style={{ flex: '1 1 220px' }}>
            <label htmlFor="p-city">City</label>
            <select id="p-city" value={city} onChange={(e) => { setCity(e.target.value); setSaved(false); }}>
              {cities.length === 0 && <option value={city}>{city}</option>}
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '2 1 280px' }}>
            <label htmlFor="p-name">Name</label>
            <input id="p-name" value={name} readOnly />
          </div>
        </div>

        <div>
          <label htmlFor="p-addr">Delivery address</label>
          <input id="p-addr" value={address} onChange={(e) => { setAddress(e.target.value); setSaved(false); }} placeholder="Flat, street, area" maxLength={300} />
        </div>

        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
            Diet
          </legend>
          <div className="row" role="radiogroup" aria-label="Diet">
            {DIETS.map((d) => (
              <label
                key={d.value}
                className="badge"
                style={{
                  minHeight: 40,
                  padding: '8px 14px',
                  cursor: 'pointer',
                  color: diet === d.value ? '#1b1206' : undefined,
                  background: diet === d.value ? 'linear-gradient(135deg, #ff7a45, #ffb347)' : undefined,
                  borderColor: diet === d.value ? 'transparent' : undefined,
                  fontWeight: diet === d.value ? 700 : 400,
                }}
              >
                <input
                  type="radio"
                  name="diet"
                  value={d.value}
                  checked={diet === d.value}
                  onChange={() => { setDiet(d.value); setSaved(false); }}
                  style={{ width: 0, height: 0, minHeight: 0, padding: 0, border: 0, position: 'absolute', opacity: 0 }}
                />
                {d.label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
            Allergies (dishes with these are always hidden)
          </legend>
          <div className="row">
            {ALLERGENS.map((a) => {
              const on = allergens.includes(a);
              return (
                <label
                  key={a}
                  className={`badge ${on ? 'danger' : ''}`}
                  style={{ minHeight: 40, padding: '8px 14px', cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggleAllergen(a)}
                    style={{ width: 0, height: 0, minHeight: 0, padding: 0, border: 0, position: 'absolute', opacity: 0 }}
                  />
                  {on ? '✕ ' : ''}
                  {a.replace('_', ' ')}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div>
          <label htmlFor="p-budget">Default budget per order (₹, optional)</label>
          <input id="p-budget" type="number" inputMode="numeric" min={1} value={budget} onChange={(e) => { setBudget(e.target.value); setSaved(false); }} placeholder="No limit" />
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Genie shows a warning when an order goes above this. A budget you state in chat is a hard cap.
          </p>
        </div>

        <div className="row">
          <button className="primary" type="submit" disabled={saving}>
            {saving ? <span className="spinner" /> : null} {saving ? 'Saving…' : 'Save profile'}
          </button>
          <Link href="/chat">
            <button type="button" className="ghost">
              Back to chat
            </button>
          </Link>
        </div>
      </form>
    </div>
  );
}
