/**
 * Step 1.2 – delete every user except the owner. Run ONLY after export-owner-data.ts succeeded.
 *
 * Usage:
 *   npx tsx scripts/purge-other-users.ts            # dry run, prints what would be removed
 *   npx tsx scripts/purge-other-users.ts --confirm  # actually deletes
 *
 * Removes for every non-owner UID: the Auth account, its node in every uid-keyed
 * top-level collection, and any entries in other collections that reference it
 * (trainerConnections, trainerInvites, trainingSessions of those connections, …).
 */
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { auth, db, OWNER_EMAIL } from './_firebase-admin';

type Dict = Record<string, unknown>;
const confirm = process.argv.includes('--confirm');

const exportsDir = resolve('private-export');
if (!existsSync(exportsDir) || !readdirSync(exportsDir).length) {
  console.error(
    'No export found in private-export/. Run export-owner-data.ts first.',
  );
  process.exit(1);
}

const owner = await auth.getUserByEmail(OWNER_EMAIL);
const ownerUid = owner.uid;

const others: { uid: string; email?: string }[] = [];
let token: string | undefined;
do {
  const page = await auth.listUsers(1000, token);
  for (const u of page.users)
    if (u.uid !== ownerUid) others.push({ uid: u.uid, email: u.email });
  token = page.pageToken;
} while (token);

const root = ((await db.ref('/').get()).val() ?? {}) as Dict;

// Also catch uids that only exist in the database (no Auth record any more).
const otherUids = new Set(others.map((o) => o.uid));
for (const key of ['users', 'userDirectory']) {
  for (const id of Object.keys((root[key] ?? {}) as Dict)) {
    if (id !== ownerUid && !otherUids.has(id)) {
      otherUids.add(id);
      others.push({ uid: id, email: '(db only)' });
    }
  }
}

const mentionsOther = (value: unknown) => {
  const s = JSON.stringify(value ?? null);
  for (const id of otherUids) if (s.includes(`"${id}"`)) return true;
  return false;
};

const updates: Dict = {};
const removedConnections = new Set<string>();
for (const [key, value] of Object.entries(root)) {
  if (!value || typeof value !== 'object' || key === 'trainingSessions')
    continue;
  for (const [id, entry] of Object.entries(value as Dict)) {
    if (id === ownerUid) continue;
    if (otherUids.has(id) || mentionsOther(entry)) {
      updates[`${key}/${id}`] = null;
      if (key === 'trainerConnections') removedConnections.add(id);
    }
  }
}
for (const id of Object.keys((root.trainingSessions ?? {}) as Dict)) {
  if (removedConnections.has(id)) updates[`trainingSessions/${id}`] = null;
}

console.log(`Owner kept: ${OWNER_EMAIL} (${ownerUid})`);
console.log(`Users to delete (${others.length}):`);
for (const o of others) console.log(`  - ${o.email ?? '(no email)'}  ${o.uid}`);
console.log(`Database paths to remove (${Object.keys(updates).length}):`);
for (const p of Object.keys(updates)) console.log(`  - ${p}`);

if (!confirm) {
  console.log('\nDry run only. Re-run with --confirm to delete.');
  process.exit(0);
}

if (Object.keys(updates).length) await db.ref('/').update(updates);
const authUids = others
  .filter((o) => o.email !== '(db only)')
  .map((o) => o.uid);
for (let i = 0; i < authUids.length; i += 1000) {
  const res = await auth.deleteUsers(authUids.slice(i, i + 1000));
  console.log(`Auth deleted: ${res.successCount}, failed: ${res.failureCount}`);
  for (const e of res.errors)
    console.log(`  ! ${authUids[i + e.index]}: ${e.error.message}`);
}
console.log('Purge done.');
process.exit(0);
