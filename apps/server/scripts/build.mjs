import { build } from 'esbuild';

await build({
  entryPoints: ['src/vercel.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: '../../api/index.js',
  external: ['@node-rs/argon2', 'pg-native'],
  logLevel: 'warning',
  minify: true,
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});
