/**
 * Step 1.1 – full local backup before any purge.
 *
 * Usage: npx tsx scripts/export-owner-data.ts
 *
 * Writes to private-export/<date>/ (gitignored):
 *   full-database.json   – raw dump of the whole Realtime Database
 *   auth-users.json      – every Firebase Auth record (metadata, claims, providers)
 *   owner/…              – everything tied to the owner's UID, split per area
 *   manifest.json        – uid, email, timestamp, counts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { UserRecord } from 'firebase-admin/auth';
import { auth, db, OWNER_EMAIL } from './_firebase-admin';

type Dict = Record<string, unknown>;

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = resolve('private-export', stamp);
const ownerDir = join(outDir, 'owner');
mkdirSync(ownerDir, { recursive: true });

const write = (file: string, data: unknown) =>
  writeFileSync(file, JSON.stringify(data ?? null, null, 2), 'utf8');

async function listAllUsers(): Promise<UserRecord[]> {
  const users: UserRecord[] = [];
  let token: string | undefined;
  do {
    const page = await auth.listUsers(1000, token);
    users.push(...page.users);
    token = page.pageToken;
  } while (token);
  return users;
}

const refersTo = (value: unknown, uid: string): boolean =>
  JSON.stringify(value ?? null).includes(`"${uid}"`);

const owner = await auth.getUserByEmail(OWNER_EMAIL);
const uid = owner.uid;
console.log(`Owner: ${OWNER_EMAIL} (${uid})`);

const root = ((await db.ref('/').get()).val() ?? {}) as Dict;
write(join(outDir, 'full-database.json'), root);

const users = await listAllUsers();
write(
  join(outDir, 'auth-users.json'),
  users.map((u) => u.toJSON()),
);

const counts: Dict = {
  topLevelKeys: Object.keys(root),
  authUsers: users.length,
};

// Owner subset: own nodes under every top-level collection keyed by uid,
// plus any entries in other collections that mention the uid (connections, invites, sessions…).
for (const [key, value] of Object.entries(root)) {
  if (!value || typeof value !== 'object') continue;
  const coll = value as Dict;
  if (uid in coll) {
    write(join(ownerDir, `${key}.json`), coll[uid]);
    counts[key] = 'own node';
    continue;
  }
  const related = Object.fromEntries(
    Object.entries(coll).filter(([, v]) => refersTo(v, uid)),
  );
  if (Object.keys(related).length) {
    write(join(ownerDir, `${key}.json`), related);
    counts[key] = Object.keys(related).length;
  }
}

// trainingSessions are keyed by connectionId – pull sessions for the owner's connections.
const connections = (root.trainerConnections ?? {}) as Dict;
const ownerConnectionIds = Object.keys(connections).filter((id) =>
  refersTo(connections[id], uid),
);
const sessions = (root.trainingSessions ?? {}) as Dict;
const ownerSessions = Object.fromEntries(
  ownerConnectionIds
    .filter((id) => id in sessions)
    .map((id) => [id, sessions[id]]),
);
if (Object.keys(ownerSessions).length) {
  write(join(ownerDir, 'trainingSessions.json'), ownerSessions);
  counts.trainingSessions = Object.keys(ownerSessions).length;
}

write(join(ownerDir, 'auth-record.json'), owner.toJSON());

const manifest = {
  email: OWNER_EMAIL,
  uid,
  exportedAt: new Date().toISOString(),
  databaseBytes: JSON.stringify(root).length,
  counts,
};
write(join(outDir, 'manifest.json'), manifest);

if (!Object.keys(root).length || !(root.users as Dict | undefined)?.[uid]) {
  console.error(
    '⚠️  Export looks incomplete (no users/<ownerUid> node). Do NOT run the purge.',
  );
  process.exit(2);
}

console.log(`Export written to ${outDir}`);
console.log(JSON.stringify(manifest, null, 2));
process.exit(0);
