import type { AddressInfo } from 'node:net';
import { createDb, runMigrations, seed, type DbHandle } from '@twiggy/db';
import { loadConfig, type AppConfig } from '../src/config';
import { createServices, type Services } from '../src/services';
import { createServerApp, startTicker } from '../src/http';
import fs from 'node:fs';
import path from 'node:path';

export const FIXED_NOW = '2026-06-15T14:30:00.000Z'; // 20:00 IST (both 10:00-23:00 and 18:00-02:00 windows open)

export interface TestApp {
  handle: DbHandle;
  services: Services;
  baseUrl: string;
  setNow(iso: string): void;
  close(): Promise<void>;
}

export async function createTestApp(opts: { fixedNow?: string; simulatorSpeed?: number; rateLimit?: number } = {}): Promise<TestApp> {
  const handle = await createDb({ memory: true });
  await runMigrations(handle);
  await seed(handle, { quiet: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    FIXED_NOW: opts.fixedNow ?? FIXED_NOW,
    SIMULATOR_SPEED: String(opts.simulatorSpeed ?? 600),
    EVAL_TOKEN_RATE_LIMIT_PER_MIN: String(opts.rateLimit ?? 1000),
    CORS_ORIGINS: '*',
  };
  const config: AppConfig = loadConfig(env);
  const services = createServices(handle, config);
  const server = createServerApp(services);
  const ticker = startTicker(services);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    handle,
    services,
    baseUrl: `http://127.0.0.1:${port}`,
    setNow(iso: string) {
      const d = new Date(iso);
      services.clock.now = () => new Date(d.getTime());
    },
    async close() {
      clearInterval(ticker);
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await handle.close();
    },
  };
}

export async function api(
  baseUrl: string,
  method: string,
  urlPath: string,
  opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

export async function evalToken(
  baseUrl: string,
  profile: { diet: string; allergens?: string[]; city?: string; budget?: number },
): Promise<string> {
  const res = await api(baseUrl, 'POST', '/api/eval/token', {
    body: { diet: profile.diet, allergens: profile.allergens ?? [], city: profile.city ?? 'Bengaluru', budget: profile.budget },
  });
  if (res.status !== 200 || !res.json?.token) throw new Error(`eval token failed: ${res.status} ${JSON.stringify(res.json)}`);
  return res.json.token;
}

export function dataAvailable(): boolean {
  return fs.existsSync(path.resolve(import.meta.dirname, '../../../data/twiggy_genie_v1/dishes.json'));
}

export const hasData = dataAvailable();
