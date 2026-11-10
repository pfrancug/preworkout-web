/**
 * Single local owner of the app (no auth). Matches the fixed `people.id`
 * row seeded by `db/migrations/001_init.sql`; all owner data is keyed by it.
 */
export const OWNER_ID = 'owner';

/** localStorage key of the person the app currently operates on. */
export const ACTIVE_PERSON_STORAGE_KEY = 'preworkout.activePersonId';
