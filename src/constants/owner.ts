/**
 * Single local owner of the app (no auth). Used as the data key wherever the
 * Firebase-era data layer still expects a user id; replaced by SQLite later.
 */
export const OWNER_ID = 'owner';
