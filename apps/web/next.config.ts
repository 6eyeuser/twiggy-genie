import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const here = path.dirname(fileURLToPath(import.meta.url));
// monorepo root = two levels above apps/web (holds pnpm-lock.yaml and the hoisted node_modules)
const root = path.resolve(here, '../..');

const nextConfig: NextConfig = {
  transpilePackages: ['@twiggy/core', '@twiggy/schemas'],
  outputFileTracingRoot: root,
  turbopack: { root },
};

export default nextConfig;
