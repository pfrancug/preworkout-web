/**
 * Single local owner of the app (no auth). Matches the fixed `people.id`
 * row seeded by `db/migrations/001_init.sql`; all owner data is keyed by it.
 */
export const OWNER_ID = 'owner';
