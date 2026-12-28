'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DishArt } from '../../components/DishArt';
import { Genie, type GeniePose } from '../../components/Genie';
import { Modal, ToastHost, useToasts } from '../../components/Kit';
import { VegMark } from '../../components/VegMark';
import { SpiceMeter } from '../../components/SpiceMeter';
import { rupees } from '../../lib/types';
import { addToCartApi, replaceCartAndAdd, type CartView } from '../../lib/cart-client';
import { dishSlug } from '../../lib/dishConfig';

interface CardDish {
  dish_id: string;
  name: string;
  price_paise: number;
  price: number;
  veg_type: string;
  spice_level: number;
  rating: number;
  prep_minutes: number;
  allergens: string[];
  jain_friendly?: boolean;
  eta_minutes: number;
}
interface CardData {
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  city: string;
  rating: number;
  open_now: boolean;
  open_hours: string;
  eta_minutes: number;
  dishes: CardDish[];
}
interface PreviewData {
  confirmation_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price_paise: number; line_total_paise: number }>;
  total_paise: number;
  eta_minutes: number;
  requires_high_value_ack: boolean;
  warnings: Array<{ code: string; message: string }>;
  delivery_address: string;
}
interface Trace {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  blocked?: boolean;
  errorCode?: string;
  summary?: string;
  duration_ms: number;
}
interface CardMessage {
  kind: 'cards';
  id: string;
  cards: CardData[];
  suggested_query?: string | null;
  hidden?: number;
  query?: string | null;
}
interface PreviewMessage {
  kind: 'preview';
  id: string;
  preview: PreviewData;
}
interface OrderMessage {
  kind: 'order';
  id: string;
  order: { id: string; restaurant_name?: string; status: string; total_paise?: number };
}
interface TextMessage {
  kind: 'text';
  id: string;
  role: 'user' | 'assistant';
  content: string;
}
interface ErrorMessage {
  kind: 'error';
  id: string;
  message: string;
  retryAfter?: number | null;
}
interface NoticeMessage {
  kind: 'notice';
  id: string;
  tone: 'default' | 'danger' | 'warn';
  text: string;
}
type ChatItem = TextMessage | CardMessage | PreviewMessage | OrderMessage | ErrorMessage | NoticeMessage;

interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
  message_count: number;
}

function historyGroup(iso: string): 'Today' | 'Yesterday' | 'Earlier' {
  const d = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  if (t >= startOfToday) return 'Today';
  if (t >= startOfToday - 86400_000) return 'Yesterday';
  return 'Earlier';
}

function relativeTime(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const SUGGESTIONS = [
  'Something spicy under ₹300',
  'Jain dinner in 30 minutes',
  'Biryani near me',
  'Show my last order',
  'Add a masala dosa',
];

let seq = 0;
const uid = () => `m${Date.now()}_${++seq}`;

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives?: number;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onresult: ((ev: any) => void) | null;
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
  onstart?: (() => void) | null;
}

interface ContextChip {
  label: string;
  query: string;
  reason: string;
  diet?: string;
  max_eta?: string;
  cuisine?: string;
  max_price?: string;
  veg?: string;
}

function stripForSpeech(raw: string): string {
  return String(raw ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>~|]/g, ' ')
    .replace(/-{3,}/g, ' ')
    .replace(/[₹]/g, ' rupees ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ChatClient() {
  const router = useRouter();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [traces, setTraces] = useState<Trace[]>([]);
  const [mode, setMode] = useState<{ provider: string; model?: string | null; demo: boolean; fallback?: boolean } | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [pendingReplace, setPendingReplace] = useState<CardDish | null>(null);
  const [geniePose, setGeniePose] = useState<GeniePose>('idle');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyCollapsed, setHistoryCollapsed] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const { toasts, push } = useToasts();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const demoNoticeShown = useRef(false);
  const bootedRef = useRef(false);
  const streamRef = useRef(0);
  // voice ordering (Part 3)
  const [speechSupported, setSpeechSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [voiceReplies, setVoiceReplies] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const recogRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceLangRef = useRef<'en-IN' | 'hi-IN'>('en-IN');
  const voiceRepliesRef = useRef(false);
  // context strip (Part 5)
  const [ctxInfo, setCtxInfo] = useState<{ slot: string; timeLabel: string; weatherText: string | null } | null>(null);
  const [ctxChips, setCtxChips] = useState<ContextChip[]>([]);

  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);

  useEffect(() => {
    voiceRepliesRef.current = voiceReplies;
  }, [voiceReplies]);

  // detect browser speech support once
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as any;
    setSpeechSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    setTtsSupported(typeof w.speechSynthesis !== 'undefined' && typeof w.SpeechSynthesisUtterance !== 'undefined');
    return () => {
      try {
        recogRef.current?.abort?.();
      } catch { /* ignore */ }
      try {
        if (typeof w.speechSynthesis !== 'undefined') w.speechSynthesis.cancel();
      } catch { /* ignore */ }
    };
  }, []);

  // context strip: profile city -> IST time slot + weather chips
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let city = 'Delhi';
        const meRes = await fetch('/api/me').catch(() => null);
        if (meRes?.ok) {
          const me = await meRes.json().catch(() => null);
          if (me?.profile?.city) city = String(me.profile.city);
        }
        const sRes = await fetch(`/api/suggestions?city=${encodeURIComponent(city)}`).catch(() => null);
        if (!sRes?.ok) return;
        const d = await sRes.json();
        if (cancelled || !d) return;
        const slotRaw = String(d.timeSlot ?? d.time_bucket ?? '');
        const slotLabel = slotRaw === 'late_night' || slotRaw === 'late' ? 'Late night' : slotRaw ? slotRaw.charAt(0).toUpperCase() + slotRaw.slice(1) : '';
        const tempC = typeof d.weather?.tempC === 'number' ? d.weather.tempC : typeof d.weather?.temp_c === 'number' ? d.weather.temp_c : null;
        const wLabel = d.weather?.label ?? (d.weather?.rainy ? 'Rainy' : d.weather?.hot ? 'Hot' : d.weather?.cold ? 'Cool' : null);
        const weatherText = d.weather
          ? `${String(wLabel ?? d.weather.condition ?? '')}${tempC != null ? ` ${Math.round(tempC)}°C` : ''}`.trim()
          : null;
        setCtxInfo({ slot: slotLabel, timeLabel: String(d.time_label ?? ''), weatherText: weatherText || null });
        const chips = Array.isArray(d.chips) ? d.chips : [];
        setCtxChips(chips.slice(0, 4));
      } catch { /* optional */ }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const stopSpeaking = () => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch { /* ignore */ }
    setSpeaking(false);
  };

  const speakReply = (raw: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const text = stripForSpeech(raw);
    if (!text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const lang = voiceLangRef.current;
      utter.lang = lang;
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      const prefix = lang.slice(0, 2).toLowerCase();
      const voice =
        voices.find((v) => (v.lang ?? '').toLowerCase() === lang.toLowerCase()) ??
        voices.find((v) => (v.lang ?? '').toLowerCase().startsWith(prefix)) ??
        voices.find((v) => /^en(-|_)/i.test(v.lang ?? '')) ??
        null;
      if (voice) utter.voice = voice;
      utter.onstart = () => setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeaking(false);
    }
  };

  const toggleListening = () => {
    if (typeof window === 'undefined') return;
    const w = window as any;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      push('Voice input is not supported in this browser. Use Chrome or Edge.', 'danger');
      return;
    }
    if (listening) {
      try {
        recogRef.current?.stop();
      } catch { /* ignore */ }
      return;
    }
    try {
      const rec: SpeechRecognitionLike = new SR();
      rec.lang = voiceLangRef.current;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        setListening(true);
        setInterim('');
      };
      rec.onresult = (ev: any) => {
        let finalText = '';
        let interimText = '';
        const start = typeof ev?.resultIndex === 'number' ? ev.resultIndex : 0;
        const results = ev?.results ?? [];
        for (let i = start; i < results.length; i++) {
          const res = results[i];
          const txt = res?.[0]?.transcript ?? '';
          if (res?.isFinal) finalText += txt;
          else interimText += txt;
        }
        if (interimText) setInterim(interimText);
        if (finalText.trim()) {
          setInterim('');
          setInput((prev) => (prev ? `${prev} ${finalText.trim()}` : finalText.trim()));
          // using the mic turns voice replies on automatically
          voiceRepliesRef.current = true;
          setVoiceReplies(true);
          inputRef.current?.focus();
          try {
            recogRef.current?.stop();
          } catch { /* ignore */ }
        }
      };
      rec.onerror = (ev: any) => {
        setListening(false);
        setInterim('');
        const err = ev?.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') push('Microphone permission was denied.', 'danger');
        else if (err !== 'aborted' && err !== 'no-speech') push('Voice input failed. Please try again.', 'danger');
      };
      rec.onend = () => {
        setListening(false);
        setInterim('');
      };
      recogRef.current = rec;
      rec.start();
    } catch {
      push('Voice input could not start.', 'danger');
    }
  };

  const scrollBottom = () => {
    requestAnimationFrame(() => {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
    });
  };

  const syncUrl = (id: string) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('c', id);
      window.history.replaceState({}, '', url.toString());
    } catch { /* ignore */ }
  };

  const toChatItems = (msgs: Array<{ role: string; content: unknown }>): ChatItem[] => {
    const out: ChatItem[] = [];
    for (const m of msgs) {
      if ((m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') continue;
      const raw = String(m.content);
      const markerIds = [...raw.matchAll(/\[\[order:([^\]]+)\]\]/g)].map((x) => x[1]!);
      const content = raw.replace(/\n?\[\[order:[^\]]+\]\]/g, '').trim();
      if (content) {
        out.push({
          kind: 'text',
          id: uid(),
          role: m.role === 'user' ? 'user' : 'assistant',
          content,
        });
      }
      const ids = [...markerIds];
      let restaurantName: string | undefined;
      let status = 'PLACED';
      let totalPaise: number | undefined;
      // Older saved chats have no marker: recover the order card from the placed-order sentence.
      if (!ids.length && m.role === 'assistant') {
        const legacy = /Order placed\. Order id ([0-9a-zA-Z-]{8,})(?: from ([^.]+))?\. Status: ([A-Z_]+)\. Total: ₹(\d+)/.exec(content);
        if (legacy) {
          ids.push(legacy[1]!);
          restaurantName = legacy[2]?.trim();
          status = legacy[3]!;
          totalPaise = Number(legacy[4]) * 100;
        }
      }
      for (const id of ids) {
        out.push({ kind: 'order', id: uid(), order: { id, restaurant_name: restaurantName, status, total_paise: totalPaise } });
      }
    }
    return out.slice(-60);
  };

  // Live order tracking for order cards: SSE first, reconnect/poll on timeouts,
  // stop at DELIVERED or CANCELLED, and close every stream when leaving.
  const orderTrackingRef = useRef<Map<string, { es?: EventSource; retry?: ReturnType<typeof setTimeout>; poll?: ReturnType<typeof setTimeout> }>>(new Map());
  const stopOrderTracking = (orderId: string) => {
    const t = orderTrackingRef.current.get(orderId);
    if (!t) return;
    if (t.es) { try { t.es.close(); } catch { /* ignore */ } }
    if (t.retry) clearTimeout(t.retry);
    if (t.poll) clearTimeout(t.poll);
    orderTrackingRef.current.delete(orderId);
  };
  const stopAllOrderTracking = () => {
    for (const id of [...orderTrackingRef.current.keys()]) stopOrderTracking(id);
  };
  const setOrderStatus = (orderId: string, status: string) => {
    if (!status) return;
    setItems((prev) =>
      prev.map((m) => (m.kind === 'order' && m.order.id === orderId ? { ...m, order: { ...m.order, status } } : m)),
    );
  };
  const pollOrderOnce = async (orderId: string) => {
    const t = orderTrackingRef.current.get(orderId);
    if (!t) return;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const status = data?.order?.status;
        if (typeof status === 'string') {
          setOrderStatus(orderId, status);
          if (status === 'DELIVERED' || status === 'CANCELLED') { stopOrderTracking(orderId); return; }
        }
      }
    } catch { /* retry below */ }
    if (orderTrackingRef.current.get(orderId) === t) {
      t.poll = setTimeout(() => void pollOrderOnce(orderId), 5000);
    }
  };
  const startOrderTracking = (orderId: string) => {
    if (!orderId || orderTrackingRef.current.has(orderId)) return;
    const state: { es?: EventSource; retry?: ReturnType<typeof setTimeout>; poll?: ReturnType<typeof setTimeout> } = {};
    orderTrackingRef.current.set(orderId, state);
    const beginPolling = () => {
      if (orderTrackingRef.current.get(orderId) !== state) return;
      state.es = undefined;
      void pollOrderOnce(orderId);
      // Try SSE again later; polling keeps the card fresh if serverless closes the stream.
      state.retry = setTimeout(() => {
        if (orderTrackingRef.current.get(orderId) === state) connectSse();
      }, 15000);
    };
    const connectSse = () => {
      if (orderTrackingRef.current.get(orderId) !== state) return;
      if (typeof EventSource === 'undefined') { beginPolling(); return; }
      try {
        const es = new EventSource(`/api/orders/${encodeURIComponent(orderId)}/stream`);
        state.es = es;
        es.addEventListener('status', (ev: MessageEvent) => {
          if (orderTrackingRef.current.get(orderId) !== state) return;
          try {
            const order = JSON.parse(ev.data);
            const status = order?.status;
            if (typeof status === 'string') {
              setOrderStatus(orderId, status);
              if (status === 'DELIVERED' || status === 'CANCELLED') { stopOrderTracking(orderId); return; }
            }
          } catch { /* ignore malformed event */ }
        });
        es.onerror = () => {
          if (orderTrackingRef.current.get(orderId) !== state) return;
          try { es.close(); } catch { /* ignore */ }
          beginPolling();
        };
        es.onopen = () => {
          if (state.retry) { clearTimeout(state.retry); state.retry = undefined; }
        };
      } catch {
        beginPolling();
      }
    };
    connectSse();
  };

  useEffect(() => {
    for (const m of items) {
      if (m.kind === 'order') {
        const s = m.order.status;
        if (s === 'DELIVERED' || s === 'CANCELLED') stopOrderTracking(m.order.id);
        else startOrderTracking(m.order.id);
      }
    }
  }, [items]);

  useEffect(() => () => stopAllOrderTracking(), []);

  const refreshConversations = async (): Promise<ConversationSummary[]> => {
    try {
      const res = await fetch('/api/conversations');
      if (!res.ok) return [];
      const data = await res.json();
      const list: ConversationSummary[] = Array.isArray(data.conversations) ? data.conversations : [];
      setConversations(list);
      return list;
    } catch {
      return [];
    }
  };

  const openConversation = async (id: string, closeDrawer = true) => {
    stopAllOrderTracking();
    setActiveId(id);
    syncUrl(id);
    setTraces([]);
    setLoadingConversation(true);
    if (closeDrawer) setHistoryOpen(false);
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`);
      if (res.ok) {
        const data = await res.json();
        setItems(toChatItems(Array.isArray(data.messages) ? data.messages : []));
      } else {
        setItems([]);
      }
    } catch {
      setItems([]);
    } finally {
      setLoadingConversation(false);
    }
  };

  const newChat = () => {
    stopAllOrderTracking();
    const id = crypto.randomUUID();
    setActiveId(id);
    syncUrl(id);
    setItems([]);
    setTraces([]);
    setHistoryOpen(false);
    setInput('');
    inputRef.current?.focus();
  };

  const deleteConversation = async (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (id === activeId) newChat();
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) await refreshConversations();
    } catch {
      await refreshConversations();
    }
  };

  const toggleHistory = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 960px)').matches) {
      setHistoryOpen((v) => !v);
    } else {
      setHistoryCollapsed((v) => !v);
    }
  };

  // load the URL conversation (or the most recent one) and the cart on mount
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    (async () => {
      const urlId = new URLSearchParams(window.location.search).get('c');
      const list = await refreshConversations();
      const id = urlId || (list.length ? list[0]!.id : crypto.randomUUID());
      setActiveId(id);
      syncUrl(id);
      try {
        const [convRes, cartRes] = await Promise.all([
          fetch(`/api/conversations/${encodeURIComponent(id)}`),
          fetch('/api/cart'),
        ]);
        if (convRes.ok) {
          const conv = await convRes.json();
          // Do not overwrite a message the user already sent while history was loading.
          setItems((prev) => (prev.length > 0 ? prev : toChatItems(Array.isArray(conv.messages) ? conv.messages : [])));
        }
        if (cartRes.ok) {
          const c = await cartRes.json().catch(() => null);
          if (c?.cart) setCart(c.cart);
        }
      } catch { /* ignore */ }
    })();
  }, []);

  useEffect(() => {
    scrollBottom();
  }, [items.length, sending]);

  const addDish = async (d: CardDish, idx: number) => {
    const res = await addToCartApi(d.dish_id, 1, 'add');
    if (res.ok && res.cart) {
      setCart(res.cart);
      setAdded((prev) => new Set(prev).add(d.dish_id));
      push(`Added ${d.name}`);
      router.refresh();
      return;
    }
    if (res.error?.code === 'CART_CONFLICT') {
      setPendingReplace(d);
      return;
    }
    push(res.error?.message || 'Could not add that dish.', 'danger');
    void idx;
  };

  const confirmReplace = async () => {
    if (!pendingReplace) return;
    const d = pendingReplace;
    setPendingReplace(null);
    const res = await replaceCartAndAdd(d.dish_id, 1);
    if (res.ok && res.cart) {
      setCart(res.cart);
      setAdded((prev) => new Set(prev).add(d.dish_id));
      push(`Cart replaced. Added ${d.name}.`);
      router.refresh();
    } else {
      push(res.error?.message || 'Could not replace the cart.', 'danger');
    }
  };

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || sending) return;
    const cid = activeId || crypto.randomUUID();
    if (!activeId) {
      setActiveId(cid);
      syncUrl(cid);
    }
    setInput('');
    setSending(true);
    setGeniePose('thinking');
    setTraces([]);
    setItems((prev) => [...prev, { kind: 'text', id: uid(), role: 'user', content: message }, { kind: 'text', id: uid(), role: 'assistant', content: '' }]);
    scrollBottom();
    const streamId = ++streamRef.current;
    let aid = '';
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message, conversation_id: cid }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.status === 429) {
        const ra = Number(res.headers.get('retry-after') ?? '0') || null;
        setItems((prev) => {
          const next = prev.slice(0, -1);
          return [...next, { kind: 'notice', id: uid(), tone: 'warn', text: `Genie is busy right now. Try again in ${ra ? `${ra} minute${ra === 1 ? '' : 's'}` : 'a moment'}.` }];
        });
        setGeniePose('sorry');
        return;
      }
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setItems((prev) => {
          const next = prev.slice(0, -1);
          return [...next, { kind: 'error', id: uid(), message: data?.error?.message || 'Genie could not answer. Try again.' }];
        });
        setGeniePose('sorry');
        return;
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let assistantText = '';
      // create a stable assistant message id for streaming updates
      aid = uid();
      setItems((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.kind === 'text' && last.role === 'assistant' && last.content === '') {
          next[next.length - 1] = { ...last, id: aid };
        }
        return next;
      });

      const handle = (ev: any) => {
        switch (ev.type) {
          case 'mode':
            setMode({ provider: ev.provider, model: ev.model, demo: Boolean(ev.demo), fallback: Boolean(ev.fallback) });
            if (ev.demo && !ev.fallback && !demoNoticeShown.current) {
              demoNoticeShown.current = true;
              setItems((prev) => {
                const last = prev[prev.length - 1];
                const notice: NoticeMessage = { kind: 'notice', id: uid(), tone: 'warn', text: 'Demo mode: no LLM key is set, so Genie is using scripted replies. Add GOOGLE_GENERATIVE_AI_API_KEY to .env for real answers.' };
                return last ? [...prev.slice(0, -1), notice, last] : [...prev, notice];
              });
            } else if (ev.fallback && !demoNoticeShown.current) {
              demoNoticeShown.current = true;
              setItems((prev) => {
                const last = prev[prev.length - 1];
                const notice: NoticeMessage = { kind: 'notice', id: uid(), tone: 'default', text: 'Quick search mode: the AI is at its free limit, so these results come straight from the menu.' };
                return last ? [...prev.slice(0, -1), notice, last] : [...prev, notice];
              });
            }
            break;
          case 'text':
            assistantText += ev.delta ?? '';
            setGeniePose('happy');
            setItems((prev) => prev.map((m) => (m.kind === 'text' && m.id === aid ? { ...m, content: assistantText } : m)));
            scrollBottom();
            break;
          case 'tool':
            setTraces((t) => [...t, ev.trace as Trace]);
            if (!ev.trace?.ok) setGeniePose('sorry');
            break;
          case 'cards':
            setItems((prev) => [...prev, { kind: 'cards', id: uid(), cards: ev.cards ?? [], suggested_query: ev.suggested_query ?? null, hidden: ev.hidden, query: ev.query ?? null }]);
            break;
          case 'preview':
            setItems((prev) => [...prev, { kind: 'preview', id: uid(), preview: ev.preview as PreviewData }]);
            break;
          case 'cart':
            if (ev.cart && typeof ev.cart === 'object') {
              const c = (ev.cart as any).items ? (ev.cart as CartView) : ((ev.cart as any).cart as CartView | undefined);
              if (c?.items) setCart(c);
            }
            router.refresh();
            break;
          case 'order':
            if (ev.order && typeof ev.order === 'object') {
              const o = ev.order as any;
              if (o.id) {
                setItems((prev) => [...prev, { kind: 'order', id: uid(), order: { id: o.id, restaurant_name: o.restaurant_name, status: o.status ?? 'PLACED', total_paise: o.total_paise } }]);
                startOrderTracking(o.id);
              }
              setGeniePose('happy');
            }
            break;
          case 'error':
            setItems((prev) => [...prev, { kind: 'error', id: uid(), message: ev.message || 'Genie hit an error. Try again.' }]);
            setGeniePose('sorry');
            break;
          case 'done': {
            const finalText = ev.message || assistantText;
            if (ev.message && !assistantText) {
              assistantText = ev.message;
              setItems((prev) => prev.map((m) => (m.kind === 'text' && m.id === aid ? { ...m, content: assistantText } : m)));
            }
            if (voiceRepliesRef.current && finalText) speakReply(finalText);
            // The reply is complete: let the user type again without waiting for the save round trip.
            if (streamRef.current === streamId) {
              setSending(false);
              setGeniePose((p) => (p === 'thinking' ? 'idle' : p));
            }
            break;
          }
          default:
            break;
        }
      };

      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const line = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            handle(JSON.parse(line.slice(6)));
          } catch { /* ignore malformed event */ }
        }
      }
      // remove an empty assistant bubble if nothing arrived
      setItems((prev) => prev.filter((m) => !(m.kind === 'text' && m.id === aid && m.content.trim() === '')));
      scrollBottom();
    } catch (e) {
      const msg = e instanceof Error && e.name === 'AbortError' ? 'Genie took too long to answer (over 20 seconds). Please try again, or use dish search and the buttons.' : 'Cannot reach the server. Check your connection and try again.';
      setItems((prev) => [
        ...prev.filter((m) => !(aid && m.kind === 'text' && m.id === aid && m.content.trim() === '')),
        { kind: 'error', id: uid(), message: msg },
      ]);
      setGeniePose('sorry');
    } finally {
      // Clear only this request's empty placeholder; a newer send may already have its own bubble.
      setItems((prev) => prev.filter((m) => !(aid && m.kind === 'text' && m.id === aid && m.content.trim() === '')));
      if (streamRef.current === streamId) {
        setSending(false);
        setGeniePose((p) => (p === 'thinking' ? 'idle' : p));
        inputRef.current?.focus();
      }
      void refreshConversations();
    }
  };

  const cartCount = cart?.item_count ?? 0;
  const tracesView = useMemo(() => traces, [traces]);
  const grouped = useMemo(() => {
    const groups: Record<'Today' | 'Yesterday' | 'Earlier', ConversationSummary[]> = { Today: [], Yesterday: [], Earlier: [] };
    for (const c of conversations) groups[historyGroup(c.updated_at)].push(c);
    return groups;
  }, [conversations]);

  return (
    <div className={`chat-page ${historyCollapsed ? 'history-collapsed' : ''}`}>
      <aside className={`chat-history ${historyOpen ? 'open' : ''}`} aria-label="Chat history">
        <div className="chat-history-head">
          <h2>Chat History</h2>
          <button
            type="button"
            className="btn btn-sm btn-ghost chat-history-close"
            onClick={() => {
              if (typeof window !== 'undefined' && window.matchMedia('(max-width: 960px)').matches) setHistoryOpen(false);
              else setHistoryCollapsed(true);
            }}
            aria-label="Collapse chat history"
          >
            ✕
          </button>
        </div>
        <button type="button" className="btn btn-primary btn-block chat-new-btn" onClick={newChat}>+ New Chat</button>
        <div className="chat-history-list">
          {conversations.length === 0 && (
            <p className="small muted" style={{ margin: 0 }}>No saved chats yet. Send a message to start one.</p>
          )}
          {(['Today', 'Yesterday', 'Earlier'] as const).map((g) =>
            grouped[g].length ? (
              <div key={g} className="chat-group">
                <div className="chat-group-label">{g}</div>
                {grouped[g].map((c) => (
                  <div key={c.id} className={`conversation-item ${c.id === activeId ? 'active' : ''}`}>
                    <button
                      type="button"
                      className="conversation-open"
                      onClick={() => void openConversation(c.id)}
                      aria-current={c.id === activeId ? 'true' : undefined}
                      title={c.title}
                    >
                      <span className="conversation-title">{c.title}</span>
                      <span className="conversation-time">{relativeTime(c.updated_at)} · {c.message_count} msg{c.message_count === 1 ? '' : 's'}</span>
                    </button>
                    <button
                      type="button"
                      className="conversation-delete"
                      onClick={() => void deleteConversation(c.id)}
                      aria-label={`Delete conversation ${c.title}`}
                      title="Delete chat"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            ) : null,
          )}
        </div>
        <div className="chat-history-foot small muted">Grouped by day. Click a chat to reopen it.</div>
      </aside>
      <div className={`chat-backdrop ${historyOpen ? 'show' : ''}`} onClick={() => setHistoryOpen(false)} aria-hidden="true" />
      <div className="chat-main">
        <div className="chat-head">
          <div className="row" style={{ gap: 12 }}>
            <button type="button" className="btn btn-sm btn-secondary chat-history-toggle" onClick={toggleHistory} aria-label="Toggle chat history">☰ History</button>
            <Genie pose={geniePose} size={56} />
            <div>
              <h1 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Genie</h1>
              <div className="small muted">
                {mode?.fallback
                  ? 'Quick search mode'
                  : mode?.demo
                    ? 'Demo mode — scripted replies'
                    : mode
                      ? `${mode.provider}${mode.model ? ` · ${mode.model}` : ''}`
                      : 'Ask for food. I check your diet and allergies.'}
              </div>
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${voiceReplies ? 'btn-primary' : 'btn-secondary'}`}
              aria-label="Toggle voice replies"
              aria-pressed={voiceReplies}
              disabled={!ttsSupported}
              title={ttsSupported ? "Speak Genie's replies aloud" : 'Voice replies are not supported in this browser'}
              onClick={() => {
                if (!ttsSupported) {
                  push('Voice replies are not supported in this browser.', 'danger');
                  return;
                }
                setVoiceReplies((v) => {
                  const next = !v;
                  voiceRepliesRef.current = next;
                  if (!next) stopSpeaking();
                  return next;
                });
              }}
            >
              🔊 Voice {voiceReplies ? 'on' : 'off'}
            </button>
            {speaking && (
              <button type="button" className="btn btn-sm btn-secondary" aria-label="Stop speaking" onClick={stopSpeaking}>
                Stop
              </button>
            )}
            <Link href="/cart" className="btn btn-sm btn-secondary">🛒 {cartCount}</Link>
          </div>
        </div>
        {mode?.demo && !mode.fallback && (
          <div className="notice notice-warn" role="status" style={{ margin: '0 var(--s-4)' }}>
            Demo mode: no LLM key is set. Replies are scripted. Add <code>GOOGLE_GENERATIVE_AI_API_KEY</code> to the environment for real answers.
          </div>
        )}

        <div className="chat-list" ref={listRef} aria-live="polite">
          {items.length === 0 && (
            <div className="chat-empty">
              <Genie pose="waving" size={110} />
              <h2>Tell me the craving.</h2>
              <p className="muted">Say what you feel like eating. I check diet and allergies, show real dishes, and only place an order after you confirm.</p>
              <div className="row" style={{ justifyContent: 'center' }}>
                {SUGGESTIONS.slice(0, 3).map((s) => (
                  <button key={s} type="button" className="chip" disabled={sending || loadingConversation} onClick={() => void send(s)}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {items.map((m) => {
            if (m.kind === 'text') {
              if (m.role === 'user') {
                return (
                  <div key={m.id} className="bubble bubble-user">
                    {m.content}
                  </div>
                );
              }
              return (
                <div key={m.id} className="bubble-row">
                  <Genie pose="idle" size={36} />
                  <div className="bubble bubble-genie">
                    {m.content || <span className="typing"><i /><i /><i /></span>}
                  </div>
                </div>
              );
            }
            if (m.kind === 'error') {
              return (
                <div key={m.id} className="notice notice-danger" role="alert">
                  {m.message}
                  {m.retryAfter ? ` Try again in ${m.retryAfter}s.` : ''}
                </div>
              );
            }
            if (m.kind === 'notice') {
              return (
                <div key={m.id} className={`notice ${m.tone === 'danger' ? 'notice-danger' : m.tone === 'warn' ? 'notice-warn' : ''}`} role="status">
                  {m.text}
                </div>
              );
            }
            if (m.kind === 'cards') {
              return (
                <div key={m.id} className="chat-cards">
                  {m.cards.length === 0 ? (
                    <div className="notice" role="status">
                      {m.suggested_query ? (
                        <>
                          Did you mean <strong>{m.suggested_query}</strong>?{' '}
                          <button type="button" className="link" onClick={() => void send(m.suggested_query!)}>Yes, search that</button>
                        </>
                      ) : (
                        'No dishes match those constraints.'
                      )}
                    </div>
                  ) : (
                    m.cards.map((c) => (
                      <div key={c.restaurant_id} className="result-card">
                        <div className="result-head">
                          <div>
                            <Link href={`/restaurants/${c.restaurant_id}`} style={{ fontWeight: 900, fontSize: 'var(--ts-2)' }}>
                              {c.restaurant_name}
                            </Link>
                            <div className="small">
                              {c.cuisine} · {c.city} · ★ {c.rating.toFixed(1)} · ⏱ {c.eta_minutes} min ·{' '}
                              <strong style={{ color: c.open_now ? 'var(--green-ink, #1b7a3d)' : 'var(--red)' }}>{c.open_now ? 'Open now' : `Closed (opens ${c.open_hours.split('-')[0]})`}</strong>
                            </div>
                          </div>
                          <span className="small muted">{c.dishes.length} matching dish{c.dishes.length === 1 ? '' : 'es'}</span>
                        </div>
                        <div className="result-dishes">
                          {c.dishes.map((d, di) => (
                            <div key={d.dish_id} className="result-dish">
                              <div className="result-dish-art">
                                <DishArt name={d.name} />
                                <span className="result-dish-num">{di + 1}</span>
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <Link href={`/restaurants/${c.restaurant_id}/dishes/${dishSlug(d.name)}?dish=${d.dish_id}`} style={{ fontWeight: 900, display: 'block' }}>
                                  {d.name}
                                </Link>
                                <div className="dish-card-meta">
                                  <VegMark type={d.veg_type} size={14} />
                                  <SpiceMeter level={d.spice_level} />
                                  <span>★ {d.rating.toFixed(1)}</span>
                                  <span>{d.prep_minutes} min</span>
                                </div>
                                <div className="row" style={{ gap: 8, marginTop: 4 }}>
                                  <strong>{rupees(d.price_paise)}</strong>
                                  <button
                                    type="button"
                                    className={`btn btn-sm ${added.has(d.dish_id) ? 'btn-secondary' : 'btn-primary'}`}
                                    onClick={() => void addDish(d, di)}
                                  >
                                    {added.has(d.dish_id) ? 'Added ✓' : 'Add to cart'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                  {m.cards.length > 0 && (
                    <div className="row">
                      {m.suggested_query && (
                        <button type="button" className="chip chip-sm" onClick={() => void send(m.suggested_query!)}>
                          Did you mean {m.suggested_query}?
                        </button>
                      )}
                      {typeof m.hidden === 'number' && m.hidden > 0 && (
                        <span className="small muted">{m.hidden} unsafe dish{m.hidden === 1 ? '' : 'es'} hidden for you</span>
                      )}
                    </div>
                  )}
                </div>
              );
            }
            if (m.kind === 'preview') {
              const p = m.preview;
              return (
                <div key={m.id} className="preview-card">
                  <div className="row-between">
                    <strong>Confirm order from {p.restaurant_name}</strong>
                    <span className="sticker sticker-yellow">PREVIEW</span>
                  </div>
                  {p.items.map((it) => (
                    <div key={it.dish_id} className="row-between small">
                      <span>{it.quantity} × {it.name}</span>
                      <span>{rupees(it.line_total_paise)}</span>
                    </div>
                  ))}
                  <div className="row-between" style={{ fontWeight: 900 }}>
                    <span>Total · ETA {p.eta_minutes} min</span>
                    <span>{rupees(p.total_paise)}</span>
                  </div>
                  {p.delivery_address && <div className="small muted">Deliver to: {p.delivery_address}</div>}
                  {p.warnings.map((w, i) => (
                    <div key={i} className={`notice ${w.code === 'HIGH_VALUE' ? 'notice-warn' : ''}`}>{w.message}</div>
                  ))}
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        void send(
                          p.requires_high_value_ack
                            ? 'Yes, I confirm the order above ₹2,000. Place it.'
                            : 'Yes, place the order.',
                        )
                      }
                    >
                      {p.requires_high_value_ack ? 'Confirm again (above ₹2,000)' : 'Yes, place it'}
                    </button>
                    <span className="small muted">Or type &quot;yes&quot; in the chat.</span>
                  </div>
                </div>
              );
            }
            if (m.kind === 'order') {
              return (
                <div key={m.id} className="preview-card" style={{ background: 'var(--yellow)' }}>
                  <div className="row-between">
                    <strong>Order placed{m.order.restaurant_name ? ` · ${m.order.restaurant_name}` : ''}</strong>
                    <span className="sticker sticker-violet">{m.order.status.replace(/_/g, ' ')}</span>
                  </div>
                  {m.order.total_paise != null && <div className="small">Total {rupees(m.order.total_paise)}</div>}
                  <div className="row">
                    <Link href={`/orders/${m.order.id}`} className="btn btn-primary btn-sm">Track order →</Link>
                    <Link href="/orders" className="btn btn-secondary btn-sm">All orders</Link>
                  </div>
                </div>
              );
            }
            return null;
          })}
          {sending && !items.some((m) => m.kind === 'text' && m.role === 'assistant' && m.content === '') && (
            <div className="bubble-row">
              <Genie pose="thinking" size={36} />
              <div className="bubble bubble-genie"><span className="typing"><i /><i /><i /></span></div>
            </div>
          )}
        </div>

        <div className="chat-composer">
          {(ctxInfo || ctxChips.length > 0) && (
            <div className="chat-context row" aria-label="Time and weather suggestions">
              {ctxInfo && (
                <span className="small muted">
                  {[ctxInfo.slot, ctxInfo.timeLabel].filter(Boolean).join(' · ')}
                  {ctxInfo.weatherText ? ` · ${ctxInfo.weatherText}` : ''}
                </span>
              )}
              {ctxChips.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="chip chip-sm chip-yellow"
                  disabled={sending}
                  title={s.reason}
                  onClick={() => void send(s.query || s.label)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
          <div className="row" style={{ gap: 6, overflowX: 'auto', paddingBottom: 8 }}>
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="chip chip-sm" disabled={sending} onClick={() => void send(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="row chat-voice-controls" style={{ gap: 6, paddingBottom: 8 }} aria-label="Voice input controls">
            <button
              type="button"
              className={`btn btn-sm ${listening ? 'btn-primary' : 'btn-secondary'}`}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              aria-pressed={listening}
              disabled={!speechSupported || sending}
              title={speechSupported ? 'Speak your order instead of typing' : 'Voice input is not supported in this browser'}
              onClick={toggleListening}
            >
              🎙 {listening ? 'Listening…' : 'Voice'}
            </button>
            <button
              type="button"
              className={`chip chip-sm ${voiceLang === 'en-IN' ? 'chip-on' : ''}`}
              aria-label="Voice input language English (India)"
              aria-pressed={voiceLang === 'en-IN'}
              disabled={!speechSupported}
              onClick={() => setVoiceLang('en-IN')}
            >
              EN-IN
            </button>
            <button
              type="button"
              className={`chip chip-sm ${voiceLang === 'hi-IN' ? 'chip-on' : ''}`}
              aria-label="Voice input language Hindi (India)"
              aria-pressed={voiceLang === 'hi-IN'}
              disabled={!speechSupported}
              onClick={() => setVoiceLang('hi-IN')}
            >
              HI-IN
            </button>
            {listening && (
              <span className="small voice-listening" role="status" aria-live="polite">
                Listening… {interim}
              </span>
            )}
          </div>
          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label htmlFor="chat-input" className="sr-only">Message Genie</label>
            <textarea
              id="chat-input"
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder={sending ? 'Genie is thinking…' : 'Tell me the craving…'}
              disabled={sending}
              maxLength={1000}
            />
            <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
              {sending ? '…' : 'Send'}
            </button>
          </form>
          <div className="small muted" style={{ marginTop: 6 }}>
            Genie places an order only after you confirm. It never retries a payment by itself.
          </div>
        </div>
      </div>

      <aside className="chat-side" aria-label="Live cart and tool trace">
        <div className="side-card">
          <div className="row-between">
            <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Live cart</h2>
            <Link href="/cart" className="small" style={{ fontWeight: 900 }}>Open cart →</Link>
          </div>
          {cart && cart.items.length > 0 ? (
            <>
              <div className="small" style={{ fontWeight: 800 }}>{cart.restaurant_name} · {cart.item_count} item{cart.item_count === 1 ? '' : 's'}</div>
              {cart.items.map((it) => (
                <div key={it.dish_id} className="row-between small">
                  <span>{it.quantity} × {it.name}</span>
                  <span>{rupees(it.line_total_paise)}</span>
                </div>
              ))}
              <div className="row-between" style={{ fontWeight: 900 }}>
                <span>Total</span>
                <span>{rupees(cart.total_paise)}</span>
              </div>
            </>
          ) : (
            <p className="small muted" style={{ margin: 0 }}>Cart is empty. Dishes you add show up here.</p>
          )}
        </div>
        <div className="side-card">
          <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Tool trace</h2>
          {tracesView.length === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>Each tool call for the last reply appears here: name, arguments, result and duration.</p>
          ) : (
            tracesView.map((t, i) => (
              <div key={i} className={`trace-row ${t.ok ? '' : 'trace-fail'}`}>
                <div className="row-between">
                  <strong className="small">{t.name}</strong>
                  <span className="small">{t.blocked ? 'blocked' : t.ok ? 'ok' : t.errorCode || 'error'} · {t.duration_ms}ms</span>
                </div>
                <code className="trace-args">{JSON.stringify(t.args)}</code>
                {t.summary && <div className="small muted">{t.summary}</div>}
              </div>
            ))
          )}
        </div>
      </aside>

      <Modal open={Boolean(pendingReplace)} title="Replace cart?" onClose={() => setPendingReplace(null)}>
        <p style={{ marginTop: 0 }}>
          Your cart has items from <strong>{cart?.restaurant_name ?? 'another restaurant'}</strong>. One restaurant per cart. Replace it and add <strong>{pendingReplace?.name}</strong>?
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setPendingReplace(null)}>Keep old cart</button>
          <button type="button" className="btn btn-primary" onClick={() => void confirmReplace()}>Replace cart</button>
        </div>
      </Modal>
      <ToastHost toasts={toasts} />
    </div>
  );
}
