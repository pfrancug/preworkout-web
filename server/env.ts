import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const projectRoot = resolve(import.meta.dirname, '..');

/** Load `.env.local` then `.env` from the project root (existing vars win). */
export const loadEnv = (): void => {
  for (const file of ['.env.local', '.env']) {
    const path = resolve(projectRoot, file);
    if (existsSync(path)) {
      process.loadEnvFile(path);
    }
  }
};
