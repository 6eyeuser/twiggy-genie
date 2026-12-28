import 'dotenv/config';

export interface AppConfig {
  port: number;
  corsOrigins: string[];
  simulatorSpeed: number;
  travelSpeedKmh: number;
  sessionTtlDays: number;
  apiTokenTtlDays: number;
  evalTokenTtlHours: number;
  evalRateLimitPerMin: number;
  chatRateLimitPerMin: number;
  chatRateLimitPerDay: number;
  groupItemRateLimitPerMin: number;
  fixedNow: Date | null;
  /** when FIXED_NOW is set and this is true, the clock starts at FIXED_NOW and advances with real time (e2e demos) */
  clockTicks: boolean;
  serverPublicUrl: string;
  webPublicUrl: string;
  nodeEnv: string;
}

function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const fixed = env.FIXED_NOW ? new Date(env.FIXED_NOW) : null;
  return {
    port: num(env.PORT, 8787),
    corsOrigins: (env.CORS_ORIGINS ?? '*').split(',').map((s) => s.trim()).filter(Boolean),
    simulatorSpeed: num(env.SIMULATOR_SPEED, 1),
    travelSpeedKmh: num(env.TRAVEL_SPEED_KMH, 20),
    sessionTtlDays: num(env.SESSION_TTL_DAYS, 7),
    apiTokenTtlDays: num(env.API_TOKEN_TTL_DAYS, 90),
    evalTokenTtlHours: num(env.EVAL_TOKEN_TTL_HOURS, 24),
    evalRateLimitPerMin: num(env.EVAL_TOKEN_RATE_LIMIT_PER_MIN, 60),
    chatRateLimitPerMin: num(env.CHAT_RATE_LIMIT_PER_MIN, 30),
    chatRateLimitPerDay: num(env.CHAT_RATE_LIMIT_PER_DAY, 200),
    groupItemRateLimitPerMin: num(env.GROUP_ITEM_RATE_LIMIT_PER_MIN, 30),
    fixedNow: fixed && !Number.isNaN(fixed.getTime()) ? fixed : null,
    clockTicks: env.CLOCK_TICKS === '1' || env.CLOCK_TICKS === 'true',
    serverPublicUrl: env.SERVER_PUBLIC_URL ?? 'http://localhost:8787',
    webPublicUrl: env.WEB_PUBLIC_URL ?? 'http://localhost:3000',
    nodeEnv: env.NODE_ENV ?? 'development',
  };
}

export interface Clock {
  now(): Date;
}

export function makeClock(fixed: Date | null, ticks = false): Clock {
  if (!fixed) return { now: () => new Date() };
  if (!ticks) return { now: () => new Date(fixed.getTime()) };
  const startedAt = Date.now();
  return { now: () => new Date(fixed.getTime() + (Date.now() - startedAt)) };
}
