'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ALLERGENS } from '../lib/types';

type LoginFx = 'idle' | 'look-right' | 'cover-eyes' | 'peek' | 'shake' | 'leave' | 'shrug';

function usePausedWhenHidden() {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const onVis = () => setPaused(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  return paused;
}

/* ---------- small decorative dish sticker for the auth stages ---------- */
function MiniDish({ x, y, fill, kind = 0 }: { x: number; y: number; fill: string; kind?: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="#080808" strokeWidth="3" strokeLinejoin="round">
      {kind % 3 === 0 ? (
        <>
          <ellipse cx="0" cy="0" rx="22" ry="9" fill="#FFF6E5" />
          <path d="M-14 0c6-10 22-10 28 0-4 7-24 8-28 0z" fill={fill} />
        </>
      ) : kind % 3 === 1 ? (
        <>
          <path d="M-18 0h36c-2 12-8 18-18 18S-16 12-18 0z" fill={fill} />
          <ellipse cx="0" cy="0" rx="18" ry="6" fill="#FFF6E5" />
        </>
      ) : (
        <>
          <rect x="-12" y="-12" width="24" height="24" rx="6" fill={fill} />
          <circle cx="0" cy="0" r="5" fill="#FFF6E5" />
        </>
      )}
    </g>
  );
}

/* ---------- Login stage: "The Genie serves" ---------- */
function LoginStage({ fx }: { fx: LoginFx }) {
  const genieY = fx === 'leave' ? -30 : 0;
  return (
    <svg className="scene" viewBox="0 0 480 360" role="img" aria-label="The Genie serves: dishes fly into a takeaway box and a scooter carries it off" aria-hidden="true">
      <defs>
        <pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2" fill="#FFF6E5" opacity="0.18" />
        </pattern>
      </defs>
      <rect width="480" height="360" fill="url(#dots)" />
      {/* lamp */}
      <g transform="translate(86 292)">
        <g className="g-lamp">
          <ellipse cx="0" cy="0" rx="46" ry="12" fill="#FFBF32" stroke="#080808" strokeWidth="4" />
          <path d="M-24-2c4-22 28-28 48-13 6 6 11 7 20 4-6 11-18 11-28 7-6 15-28 17-40 2z" fill="#FFBF32" stroke="#080808" strokeWidth="4" strokeLinejoin="round" />
        </g>
      </g>
      {/* genie pops out */}
      <g transform={`translate(96 ${118 + genieY})`}><g className="g-genie-pop">
        <path d="M26 50c-14 0-24 12-24 30 0 16 10 28 28 28s28-12 28-28c0-18-10-30-24-30z" fill="#7B3FE4" stroke="#080808" strokeWidth="4" transform="translate(-6 -24) scale(0.85)" />
        <path d="M20 10c-3-10 5-18 16-18s19 8 16 18c-2 4-7 6-16 6s-14-2-16-6z" fill="#FFBF32" stroke="#080808" strokeWidth="4" />
        <ellipse cx="36" cy="31" rx="19" ry="16" fill="#7B3FE4" stroke="#080808" strokeWidth="4" />
        {fx === 'cover-eyes' ? (
          <>
            <rect x="21" y="26" width="14" height="10" rx="4" fill="#FFBF32" stroke="#080808" strokeWidth="3" />
            <rect x="37" y="26" width="14" height="10" rx="4" fill="#FFBF32" stroke="#080808" strokeWidth="3" />
          </>
        ) : fx === 'peek' ? (
          <>
            <circle cx="31" cy="30" r="3" fill="#080808" />
            <circle cx="44" cy="30" r="3" fill="#080808" />
            <rect x="22" y="32" width="14" height="7" rx="3" fill="#FFBF32" stroke="#080808" strokeWidth="2.5" />
          </>
        ) : fx === 'look-right' || fx === 'leave' ? (
          <>
            <circle cx="35" cy="30" r="3" fill="#080808" />
            <circle cx="48" cy="30" r="3" fill="#080808" />
          </>
        ) : fx === 'shrug' ? (
          <>
            <path d="M27 30c2-3 6-3 8 0M40 30c2-3 6-3 8 0" stroke="#080808" strokeWidth="3" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <>
            <circle cx="31" cy="30" r="3" fill="#080808" />
            <circle cx="43" cy="30" r="3" fill="#080808" />
            <circle cx="32" cy="29" r="1" fill="#FFF6E5" />
            <circle cx="44" cy="29" r="1" fill="#FFF6E5" />
          </>
        )}
        <path d="M29 40c4 4 10 4 14 0" stroke="#080808" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M12 66c-8 2-12 10-10 18 5 1 10-3 13-10" fill="#7B3FE4" stroke="#080808" strokeWidth="4" strokeLinejoin="round" />
        <path d="M62 66c8-4 10-16 6-22-6 1-9 5-10 12" fill="#7B3FE4" stroke="#080808" strokeWidth="4" strokeLinejoin="round" />
      </g></g>
      {/* dishes arcing into the box */}
      <g>
        <g transform="translate(250 84)"><g className="g-dish-arc"><MiniDish x={0} y={0} fill="#F32920" kind={0} /></g></g>
        <g transform="translate(282 112)"><g className="g-dish-arc" style={{ animationDelay: '0.9s' }}><MiniDish x={0} y={0} fill="#FFBF32" kind={1} /></g></g>
        <g transform="translate(238 140)"><g className="g-dish-arc" style={{ animationDelay: '1.8s' }}><MiniDish x={0} y={0} fill="#FF7AB6" kind={2} /></g></g>
        <g transform="translate(296 150)"><g className="g-dish-arc" style={{ animationDelay: '2.7s' }}><MiniDish x={0} y={0} fill="#FFF6E5" kind={0} /></g></g>
      </g>
      {/* takeaway box */}
      <g transform="translate(330 236)"><g className="g-box">
        <path d="M-40 0h80v52H-40z" fill="#FFBF32" stroke="#080808" strokeWidth="4" strokeLinejoin="round" />
        <path d="M-22 0v52M22 0v52" stroke="#080808" strokeWidth="3" />
        <path className="g-box-lid" d="M-44 0h88l-8-18h-72z" fill="#FFF6E5" stroke="#080808" strokeWidth="4" strokeLinejoin="round" />
        <circle cx="0" cy="26" r="9" fill="#F32920" stroke="#080808" strokeWidth="3" />
      </g></g>
      {/* scooter leaves */}
      <g transform="translate(150 296)"><g className="g-scooter">
        <circle cx="-28" cy="20" r="13" fill="#080808" />
        <circle cx="42" cy="20" r="13" fill="#080808" />
        <circle cx="-28" cy="20" r="5" fill="#FFF6E5" />
        <circle cx="42" cy="20" r="5" fill="#FFF6E5" />
        <path d="M-42 12c6-18 28-22 44-22l18 2 10 22h-72z" fill="#F32920" stroke="#080808" strokeWidth="4" strokeLinejoin="round" />
        <rect x="-30" y="23" width="66" height="22" rx="6" fill="#FFBF32" stroke="#080808" strokeWidth="4" />
        <path d="M26 14l8-24" stroke="#080808" strokeWidth="5" />
      </g></g>
      {/* ticker loop */}
      <g transform="translate(0 342)">
        <rect width="480" height="0" fill="none" />
      </g>
    </svg>
  );
}

/* ---------- Signup stage: "Build your thali" ---------- */
interface SignupStageProps {
  step: number;
  diet: string;
  allergens: string[];
  done: boolean;
  completedSteps: number;
}
function SignupStage({ step, diet, allergens, done, completedSteps }: SignupStageProps) {
  const items = [
    { x: 130, y: 178, fill: '#FFBF32', kind: 0 }, // name
    { x: 190, y: 162, fill: '#F32920', kind: 1 }, // email + password
    { x: 250, y: 176, fill: '#FFF6E5', kind: 2 }, // address
    { x: 300, y: 196, fill: diet === 'nonveg' ? '#F32920' : '#3fa34d', kind: 0 }, // diet
    { x: 160, y: 214, fill: '#7B3FE4', kind: 1 }, // allergens
    { x: 226, y: 208, fill: '#FF7AB6', kind: 2 }, // budget
  ];
  const shown = items.slice(0, done ? items.length : completedSteps);
  return (
    <svg className="scene" viewBox="0 0 480 360" role="img" aria-label="Build your thali: each step drops an item on the plate" aria-hidden="true">
      <defs>
        <pattern id="sdots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2" fill="#FFF6E5" opacity="0.18" />
        </pattern>
      </defs>
      <rect width="480" height="360" fill="url(#sdots)" />
      {/* plate */}
      <g transform="translate(230 200)">
        <ellipse cx="0" cy="34" rx="170" ry="62" fill="#080808" opacity="0.35" />
        <ellipse cx="0" cy="24" rx="170" ry="62" fill="#FFF6E5" stroke="#080808" strokeWidth="4" />
        <ellipse cx="0" cy="24" rx="128" ry="44" fill="#FFBF32" opacity="0.5" stroke="#080808" strokeWidth="3" strokeDasharray="8 8" />
        {shown.map((it, i) => (
          <g key={i} className="g-thali-item" style={{ animationDelay: `${i * 40}ms` }}>
            <MiniDish x={it.x - 230} y={it.y - 200} fill={it.fill} kind={it.kind} />
          </g>
        ))}
        {done && (
          <g className="g-blocked-badge" transform="translate(60 -74)">
            <rect x="-58" y="-14" width="116" height="28" rx="8" fill="#FFBF32" stroke="#080808" strokeWidth="3" transform="rotate(-4)" />
            <text x="0" y="5" textAnchor="middle" fontSize="13" fontWeight="900" fill="#080808" transform="rotate(-4)" style={{ fontFamily: 'Archivo, sans-serif' }}>
              THALI READY!
            </text>
          </g>
        )}
      </g>
      {/* blocked allergens bounce off */}
      {allergens.map((a, i) => (
        <g key={a} className="g-blocked" style={{ animationDelay: `${i * 80}ms` }}>
          <g transform={`translate(${392 - i * 14} ${104 + i * 34}) rotate(${6 + i * 4})`}>
            <rect x="-52" y="-15" width="104" height="30" rx="8" fill="#F32920" stroke="#080808" strokeWidth="3" />
            <text x="0" y="5" textAnchor="middle" fontSize="11" fontWeight="900" fill="#FFFFFF" style={{ fontFamily: 'Archivo, sans-serif' }}>
              BLOCKED FOR YOU
            </text>
            <text x="0" y="-20" textAnchor="middle" fontSize="11" fontWeight="800" fill="#FFF6E5" style={{ fontFamily: 'Archivo, sans-serif' }}>
              {a.replace('_', ' ')}
            </text>
          </g>
        </g>
      ))}
      {/* Genie presents the plate on success */}
      <g transform="translate(44 66)"><g className="g-genie-pop" style={{ animationDelay: '0.3s' }}>
        <path d="M26 50c-14 0-24 12-24 30 0 16 10 28 28 28s28-12 28-28c0-18-10-30-24-30z" fill="#7B3FE4" stroke="#080808" strokeWidth="4" transform="translate(-2 -18) scale(0.72)" />
        <path d="M20 10c-3-10 5-18 16-18s19 8 16 18c-2 4-7 6-16 6s-14-2-16-6z" fill="#FFBF32" stroke="#080808" strokeWidth="4" transform="scale(0.84)" />
        <ellipse cx="30" cy="30" rx="17" ry="15" fill="#7B3FE4" stroke="#080808" strokeWidth="4" />
        <path d="M23 31c2-3 6-3 8 0M33 31c2-3 6-3 8 0" stroke="#080808" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M25 39c3 3 9 3 12 0" stroke="#080808" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g></g>
      <g transform={`translate(${300 + step * 18} 62)`}>
        <rect x="-42" y="-16" width="84" height="32" rx="10" fill="#FFBF32" stroke="#080808" strokeWidth="3" transform="rotate(3)" />
        <text x="0" y="5" textAnchor="middle" fontSize="13" fontWeight="900" fill="#080808" transform="rotate(3)" style={{ fontFamily: 'Archivo, sans-serif' }}>
          {done ? 'ALL SET!' : `STEP ${Math.min(3, step)}/3`}
        </text>
      </g>
    </svg>
  );
}

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const isSignup = mode === 'signup';
  const paused = usePausedWhenHidden();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [city, setCity] = useState('Delhi');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState('');
  const [cities, setCities] = useState<string[]>(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']);
  const [step, setStep] = useState(1);
  const [completedSteps, setCompletedSteps] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fx, setFx] = useState<LoginFx>('idle');
  const [done, setDone] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isSignup) return;
    fetch('/api/cities')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.cities) && d.cities.length) setCities(d.cities);
      })
      .catch(() => {});
  }, [isSignup]);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      setFx('shrug');
      return;
    }
    setBusy(true);
    setFx('shake');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not log in.');
        setFx('shrug');
        return;
      }
      setFx('leave');
      setDone(true);
      setTimeout(() => {
        router.push('/discover');
        router.refresh();
      }, 500);
    } catch {
      setError('Cannot reach the server. Check that it is running and try again.');
      setFx('shrug');
    } finally {
      setBusy(false);
    }
  };

  const submitSignup = async () => {
    setError(null);
    if (!name.trim()) return setError('Enter your name.');
    if (!emailOk) return setError('Enter a valid email.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (!city.trim()) return setError('Choose your city.');
    let budgetNum: number | null = null;
    if (budget.trim() !== '') {
      budgetNum = Number(budget);
      if (!Number.isFinite(budgetNum) || budgetNum <= 0) return setError('Budget must be a positive number in rupees.');
      budgetNum = Math.round(budgetNum);
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password, name: name.trim() }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not create the account.');
        return;
      }
      const prof = await fetch('/api/me', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: address.trim(), city: city.trim(), diet, allergens, default_budget: budgetNum }),
      });
      if (!prof.ok) {
        const pd: any = await prof.json().catch(() => ({}));
        setError(pd?.error?.message || 'Account created, but the profile could not be saved. You can set it on the profile page.');
        router.push('/profile?welcome=1');
        router.refresh();
        return;
      }
      setDone(true);
      setTimeout(() => {
        router.push('/discover');
        router.refresh();
      }, 900);
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  /* ---------- signup steps ---------- */
  const nextSignup = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (step === 1) {
      if (!name.trim()) return setError('Enter your name.');
      if (!emailOk) return setError('Enter a valid email.');
      if (password.length < 8) return setError('Password must be at least 8 characters.');
      setCompletedSteps(1);
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!city.trim()) return setError('Choose your city.');
      setCompletedSteps(3);
      setStep(3);
      return;
    }
    if (step === 3) {
      setCompletedSteps(5);
      void submitSignup();
    }
  };

  if (isSignup) {
    return (
      <div className="auth-page">
        <div className={`auth-stage ${paused ? 'g-paused' : ''}`}>
          <div className="auth-stage-art">
            <SignupStage step={step} diet={diet} allergens={allergens} done={done} completedSteps={completedSteps} />
          </div>
          <div className="auth-stage-title">Build your thali</div>
          <div className="auth-stage-dots" aria-hidden="true">
            {[1, 2, 3].map((i) => (
              <span key={i} className={i <= step ? 'on' : ''} />
            ))}
          </div>
        </div>
        <div className="auth-form-side">
          <form className="auth-card" onSubmit={nextSignup} noValidate>
            <div className="auth-progress" aria-hidden="true">
              <span className={step >= 1 ? 'on' : ''} />
              <span className={step >= 2 ? 'on' : ''} />
              <span className={step >= 3 ? 'on' : ''} />
            </div>
            <div>
              <h1>{step === 1 ? 'Create your account' : step === 2 ? 'Where should we deliver?' : 'What do you eat?'}</h1>
              <p className="auth-sub" style={{ marginTop: 6 }}>
                {step === 1 ? 'Step 1 of 3 — name, email and password.' : step === 2 ? 'Step 2 of 3 — your delivery address and city.' : 'Step 3 of 3 — diet, allergies and budget. Genie checks every dish.'}
              </p>
            </div>
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            {step === 1 && (
              <>
                <div className="field">
                  <label htmlFor="name">Name</label>
                  <input id="name" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
                </div>
                <div className="field">
                  <label htmlFor="email">Email</label>
                  <input id="email" name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                </div>
                <div className="field">
                  <label htmlFor="password">Password</label>
                  <div className="password-wrap">
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                    />
                    <button type="button" className="password-toggle" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
              </>
            )}
            {step === 2 && (
              <>
                <div className="field">
                  <label htmlFor="city">City</label>
                  <select id="city" value={city} onChange={(e) => setCity(e.target.value)}>
                    {cities.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="address">Delivery address</label>
                  <input id="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Flat, street, area" maxLength={300} />
                  <p className="field-hint">Used for the delivery preview. You can change it later.</p>
                </div>
              </>
            )}
            {step === 3 && (
              <>
                <div className="field">
                  <label>Diet</label>
                  <div className="row" role="group" aria-label="Diet">
                    {[
                      { v: 'veg', l: 'Vegetarian' },
                      { v: 'nonveg', l: 'Non-veg' },
                      { v: 'eggetarian', l: 'Egg' },
                      { v: 'jain', l: 'Jain' },
                    ].map((d) => (
                      <button key={d.v} type="button" className={`chip ${diet === d.v ? 'chip-on' : ''}`} aria-pressed={diet === d.v} onClick={() => setDiet(d.v)}>
                        {d.l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label>Allergies</label>
                  <div className="row" role="group" aria-label="Allergens">
                    <button type="button" className={`chip ${allergens.length === 0 ? 'chip-on' : ''}`} aria-pressed={allergens.length === 0} onClick={() => setAllergens([])}>
                      None
                    </button>
                    {ALLERGENS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        className={`chip chip-danger ${allergens.includes(a) ? 'chip-on' : ''}`}
                        aria-pressed={allergens.includes(a)}
                        onClick={() => setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                  <p className="field-hint">Dishes with these are always hidden.</p>
                </div>
                <div className="field">
                  <label htmlFor="budget">Default budget (₹, optional)</label>
                  <input id="budget" type="number" inputMode="numeric" min={1} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="No limit" />
                </div>
              </>
            )}
            <div className="auth-step-row">
              {step > 1 ? (
                <button type="button" className="btn btn-ghost" onClick={() => { setError(null); setStep(step - 1); }}>
                  ← Back
                </button>
              ) : (
                <Link href="/login" className="btn btn-ghost">← Log in instead</Link>
              )}
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Please wait…' : step === 3 ? 'Create account' : 'Next →'}
              </button>
            </div>
            <p className="auth-switch">
              Already have an account? <Link href="/login" className="link">Log in</Link>
            </p>
          </form>
        </div>
      </div>
    );
  }

  /* ---------- login ---------- */
  return (
    <div className="auth-page">
      <div className={`auth-stage ${paused ? 'g-paused' : ''}`}>
        <div className="auth-stage-art">
          <LoginStage fx={fx} />
        </div>
        <div className="auth-stage-title">
          <span className="g-ticker-loop">
            <span>Tell me the craving</span>
            <span>★</span>
            <span>Tell me the craving</span>
          </span>
        </div>
        <div className="auth-stage-dots" aria-hidden="true">
          <span className="on" />
          <span className="on" />
          <span />
        </div>
      </div>
      <div className="auth-form-side">
        <form className="auth-card" onSubmit={submitLogin} noValidate>
          <div>
            <h1>Welcome back</h1>
            <p className="auth-sub" style={{ marginTop: 6 }}>Log in to chat with Genie and see your orders.</p>
          </div>
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              ref={emailRef}
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onFocus={() => setFx('look-right')}
              onBlur={() => setFx('idle')}
              placeholder="you@example.com"
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password-wrap">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fx !== 'peek') setFx('cover-eyes');
                }}
                onFocus={() => setFx('cover-eyes')}
                onBlur={() => setFx('idle')}
                placeholder="Your password"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => {
                  setShowPassword((v) => !v);
                  setFx(showPassword ? 'cover-eyes' : 'peek');
                }}
                onMouseDown={(e) => e.preventDefault()}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || done}>
            {busy ? 'Logging in…' : done ? 'Opening Genie…' : 'Log in'}
          </button>
          <p className="auth-switch">
            New to Twiggy Genie? <Link href="/signup" className="link">Sign up</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
