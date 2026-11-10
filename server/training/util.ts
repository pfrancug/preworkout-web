import type { DB } from '../db.ts';

export type { DB };

export const now = () => new Date().toISOString();
export const bool = (v: boolean) => (v ? 1 : 0);
export const parseList = <T = string>(json: string | null): T[] =>
  json ? (JSON.parse(json) as T[]) : [];
