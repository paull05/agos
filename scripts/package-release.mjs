/**
 * Builds a clean, client-ready AGOS release directory under release/agos-v1.1.0/
 * Excludes node_modules, local data/, .env, and temporary files.
 *
 * Usage:
 *   npm run package:release
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
const releaseName = `agos-v${pkg.version}`;
const releaseRoot = path.join(ROOT_DIR, 'release');
const targetDir = path.join(releaseRoot, releaseName);

if (fs.existsSync(targetDir)) {
  fs.rmSync(targetDir, { recursive: true, force: true });
}
fs.mkdirSync(targetDir, { recursive: true });

const INCLUDE_ITEMS = [
  'docs',
  'hardware',
  'public',
  'scripts',
  'server',
  'src',
  'test',
  '.dockerignore',
  '.env.example',
  '.gitignore',
  'Dockerfile',
  'eslint.config.mjs',
  'index.html',
  'package.json',
  'package-lock.json',
  'README.md',
  'render.yaml',
  'start-agos.bat',
  'tsconfig.json',
  'vercel.json',
  'vite.config.ts',
];

for (const item of INCLUDE_ITEMS) {
  const src = path.join(ROOT_DIR, item);
  const dst = path.join(targetDir, item);
  if (fs.existsSync(src)) {
    fs.cpSync(src, dst, { recursive: true });
  }
}

console.log(`Clean commercial release prepared at: ${targetDir}`);
