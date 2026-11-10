/**
 * Shared Firebase Admin init for one-off maintenance scripts.
 * Uses GOOGLE_APPLICATION_CREDENTIALS or falls back to secrets/google-credentials.json.
 * Database URL comes from VITE_FIREBASE_DATABASE_URL (.env) or FIREBASE_DATABASE_URL.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';

function readDotEnv(): Record<string, string> {
  const path = resolve('.env');
  if (!existsSync(path)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

const env = readDotEnv();
const credPath =
  process.env.GOOGLE_APPLICATION_CREDENTIALS ??
  resolve('secrets/google-credentials.json');
const databaseURL =
  process.env.FIREBASE_DATABASE_URL ?? env.VITE_FIREBASE_DATABASE_URL;

if (!existsSync(credPath)) {
  console.error(`Service account not found: ${credPath}`);
  process.exit(1);
}
if (!databaseURL) {
  console.error('Missing VITE_FIREBASE_DATABASE_URL in .env');
  process.exit(1);
}

initializeApp({ credential: cert(credPath), databaseURL });

export const auth = getAuth();
export const db = getDatabase();
export const OWNER_EMAIL = 'piotr.francug@gmail.com';
