// Downloads and unzips the Twiggy Genie dataset into data/ (gitignored).
// Usage: node scripts/fetch-data.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip';
const DATA_DIR = path.join(ROOT, 'data');
const OUT = path.join(DATA_DIR, 'twiggy_genie_v1');
const ZIP = path.join(DATA_DIR, 'twiggy_genie_v1.zip');

const expected = ['restaurants.json', 'dishes.json', 'intents.json', 'README.md', 'restaurants.csv', 'dishes.csv'];

if (expected.every((f) => fs.existsSync(path.join(OUT, f)))) {
  console.log('Dataset already present in data/twiggy_genie_v1');
  process.exit(0);
}

fs.mkdirSync(DATA_DIR, { recursive: true });
console.log('Downloading', URL);
const res = await fetch(URL);
if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
fs.writeFileSync(ZIP, Buffer.from(await res.arrayBuffer()));
console.log('Saved', ZIP, fs.statSync(ZIP).size, 'bytes');

// Use the zip tool when available, else PowerShell Expand-Archive on Windows.
try {
  execFileSync('unzip', ['-o', '-q', ZIP, '-d', DATA_DIR], { stdio: 'inherit' });
} catch {
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Expand-Archive -Force -Path '${ZIP}' -DestinationPath '${DATA_DIR}'`,
  ], { stdio: 'inherit' });
}

const missing = expected.filter((f) => !fs.existsSync(path.join(OUT, f)));
if (missing.length) {
  console.error('Missing files after unzip:', missing);
  process.exit(1);
}
console.log('Dataset ready:', OUT);
