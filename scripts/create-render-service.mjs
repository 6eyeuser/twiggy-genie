// Creates (or updates) the Render web service "twiggy-genie-server" for apps/server and deploys it.
// Usage: RENDER_API_KEY=... node scripts/create-render-service.mjs
// Neon + Vercel are already set up; read the env values from .env / .env.local.
import fs from 'node:fs';

const RKEY = process.env.RENDER_API_KEY;
if (!RKEY) {
  console.error('RENDER_API_KEY is missing. Run: RENDER_API_KEY=<key> node scripts/create-render-service.mjs');
  process.exit(1);
}
const readEnv = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
const pick = (text, key) => {
  const m = new RegExp(`^${key}=(.+)$`, 'm').exec(text);
  return m ? m[1].trim().replace(/^"|"$/g, '') : '';
};
const groq = pick(readEnv('.env'), 'GROQ_API_KEY');
const local = readEnv('.env.local');
const db = pick(local, 'DATABASE_URL');
const WEB_URL = pick(local, 'WEB_PUBLIC_URL') || 'https://twiggy-genie-nine-sandy.vercel.app';
const NAME = 'twiggy-genie-server';
const URL_EXPECTED = `https://${NAME}.onrender.com`;
const API = 'https://api.render.com/v1';
const headers = { authorization: `Bearer ${RKEY}`, 'content-type': 'application/json' };

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}

if (!db) throw new Error('DATABASE_URL is not set in .env.local');

const list = await api('GET', '/services?limit=50');
const found = Array.isArray(list.json) ? list.json.find((x) => x.service?.name === NAME) : null;
let svc = found?.service;

const serviceDetails = {
  env: 'node',
  envSpecificDetails: {
    buildCommand: 'corepack enable && pnpm install --frozen-lockfile --prod=false && pnpm --filter @twiggy/db migrate',
    startCommand: 'pnpm --filter @twiggy/server exec tsx src/index.ts',
  },
  healthCheckPath: '/api/health',
};

if (!svc) {
  const created = await api('POST', '/services', {
    type: 'web_service',
    name: NAME,
    ownerId: 'tea-dacdit0n74is73cprqpg',
    repo: 'https://github.com/6eyeuser/twiggy-genie',
    branch: 'main',
    autoDeploy: 'yes',
    plan: 'free',
    region: 'singapore',
    envVars: [
      { key: 'DATABASE_URL', value: db },
      { key: 'GROQ_API_KEY', value: groq },
      { key: 'CORS_ORIGINS', value: WEB_URL },
      { key: 'WEB_PUBLIC_URL', value: WEB_URL },
      { key: 'SERVER_PUBLIC_URL', value: URL_EXPECTED },
      { key: 'NODE_VERSION', value: '22' },
      { key: 'NODE_ENV', value: 'production' },
    ],
    serviceDetails,
  });
  if (created.status >= 400) {
    console.error('Create failed:', created.status, JSON.stringify(created.json));
    process.exit(1);
  }
  svc = created.json?.service ?? created.json;
}

const url = svc.serviceDetails?.url || svc.url || URL_EXPECTED;
if (svc.id) {
  await api('PUT', `/services/${svc.id}`, { serviceDetails });
  const envSet = await api('PUT', `/services/${svc.id}/env-vars`, {
    envVars: [
      { key: 'DATABASE_URL', value: db },
      { key: 'GROQ_API_KEY', value: groq },
      { key: 'CORS_ORIGINS', value: WEB_URL },
      { key: 'WEB_PUBLIC_URL', value: WEB_URL },
      { key: 'SERVER_PUBLIC_URL', value: url },
      { key: 'NODE_VERSION', value: '22' },
      { key: 'NODE_ENV', value: 'production' },
    ],
  });
  if (envSet.status >= 400) console.error('Env update failed:', envSet.status, JSON.stringify(envSet.json));
  const dep = await api('POST', `/services/${svc.id}/deploys`, { clearCache: 'do_not_clear' });
  console.log(JSON.stringify({ id: svc.id, url, deploy: dep.status, dashboard: svc.dashboardUrl }));
  if (url !== URL_EXPECTED) console.log(`Update SERVER_URL / MCP_URL / SERVER_PUBLIC_URL on Vercel to ${url}`);
}
