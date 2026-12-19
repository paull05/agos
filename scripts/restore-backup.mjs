/**
 * Safe SQLite Database Restore Utility for AGOS
 * Usage:
 *   node scripts/restore-backup.mjs data/backups/agos-backup-2026-....db
 *
 * Stop the AGOS server before running restore.
 * Automatically creates a pre-restore safety snapshot before overwriting data/agos.db.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from '../server/env.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

loadEnvFile(path.join(ROOT_DIR, '.env'));

const backupArg = process.argv[2];
if (!backupArg) {
  console.error('Usage: node scripts/restore-backup.mjs <path-to-backup.db>');
  process.exit(1);
}

const sourceBackup = path.resolve(ROOT_DIR, backupArg);
if (!fs.existsSync(sourceBackup)) {
  console.error(`Backup file not found: ${sourceBackup}`);
  process.exit(1);
}

const targetDb = path.resolve(ROOT_DIR, process.env.AGOS_DB_PATH || path.join('data', 'agos.db'));
const safetyDir = path.join(path.dirname(targetDb), 'backups');
fs.mkdirSync(safetyDir, { recursive: true });

if (fs.existsSync(targetDb)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safetyCopy = path.join(safetyDir, `pre-restore-safety-${stamp}.db`);
  fs.copyFileSync(targetDb, safetyCopy);
  console.log(`Created pre-restore safety backup: ${safetyCopy}`);
}

for (const suffix of ['-wal', '-shm']) {
  const sidecar = `${targetDb}${suffix}`;
  if (fs.existsSync(sidecar)) {
    fs.unlinkSync(sidecar);
  }
}

fs.copyFileSync(sourceBackup, targetDb);
console.log(`Successfully restored ${targetDb} from ${sourceBackup}.`);
console.log('You may now restart the AGOS server (`npm start`).');
