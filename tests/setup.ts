/**
 * Tests must never touch the real Turso database: scrub the production
 * connection variables inherited from the shell / .env before any test file
 * runs, so importing server code can never open a network connection.
 * Migration tests additionally use in-memory libsql clients only.
 */
delete process.env.DATABASE_URL;
delete process.env.DATABASE_TOKEN;
delete process.env.DATABASE_EMBEDDED_REPLICA;
delete process.env.DATABASE_REPLICA_PATH;
