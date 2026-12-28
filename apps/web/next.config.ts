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

// The web domain also serves the grader/test endpoints by proxying them to the API server:
//   /api/health, /api/eval/token, /mcp
// Keep the existing local /api/* routes untouched (rewrites only run when no local route matches).
const serverUrl = (process.env.SERVER_URL || process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:8787').replace(/\/+$/, '');
const mcpUrl = (process.env.MCP_URL || `${serverUrl}/mcp`).replace(/\/+$/, '');

const nextConfig: NextConfig = {
  transpilePackages: ['@twiggy/core', '@twiggy/schemas'],
  outputFileTracingRoot: root,
  turbopack: { root },
  async rewrites() {
    return [
      { source: '/api/health', destination: `${serverUrl}/api/health` },
      { source: '/api/eval/token', destination: `${serverUrl}/api/eval/token` },
      { source: '/mcp', destination: mcpUrl },
    ];
  },
};

export default nextConfig;
