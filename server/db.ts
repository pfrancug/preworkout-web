// Facade: implementation split into ./db-migrate.ts (migration machinery)
// and ./db-connection.ts (connection factory); re-exported here so existing
// callers keep importing from ./db.ts unchanged.

export type { IOpenedDatabase } from './db-connection.ts';
export { openDatabase, resolveDbPath } from './db-connection.ts';
export { migrate, migrationChecksum } from './db-migrate.ts';
