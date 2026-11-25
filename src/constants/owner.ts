/**
 * `people.id` of the original owner's main profile (seeded by
 * `db/migrations/001_init.sql`). Other accounts get a random id; the app uses
 * the `isOwner` profile from `/api/people` and this only as a last resort.
 */
export const OWNER_ID = 'owner';

/** localStorage key of the person the app currently operates on. */
export const ACTIVE_PERSON_STORAGE_KEY = 'preworkout.activePersonId';
