import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import type { NextConfig } from 'next';

const here = path.dirname(fileURLToPath(import.meta.url));
// monorepo root = two levels above apps/web (holds pnpm-lock.yaml and the hoisted node_modules)
const root = path.resolve(here, '../..');

// Next only reads .env files inside apps/web. The repo keeps one .env at the root
// (LLM_PROVIDER, LLM_MODEL, GROQ_API_KEY, ...). Load it here, server-side only, without
// overriding variables that the host already set.
loadEnv({ path: path.join(root, '.env'), override: false, quiet: true });

const nextConfig: NextConfig = {
  transpilePackages: ['@twiggy/core', '@twiggy/schemas'],
  outputFileTracingRoot: root,
  turbopack: { root },
};

export default nextConfig;
