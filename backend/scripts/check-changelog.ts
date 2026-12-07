/**
 * Check the changelog list and that a version is announced once.
 *
 *     npx ts-node -T scripts/check-changelog.ts
 */
import assert from 'node:assert/strict';
import { CHANGELOG } from '../src/modules/changelog/changelog';
import { ChangelogService } from '../src/modules/changelog/changelog.service';

assert.ok(CHANGELOG.length > 0);
const versions = CHANGELOG.map((r) => r.version);
assert.equal(new Set(versions).size, versions.length, 'versions are unique');
for (const [i, r] of CHANGELOG.entries()) {
  assert.match(r.version, /^\d{4}\.\d{2}\.\d{2}$/);
  assert.equal(r.date, r.version.replace(/\./g, '-'), 'the version is the deploy date');
  assert.ok(!Number.isNaN(Date.parse(r.date)));
  if (i > 0) assert.ok(r.version < CHANGELOG[i - 1].version, 'newest first');
  assert.ok(r.changes.length > 0, `${r.version} has changes`);
  for (const c of r.changes) assert.ok(c.en.trim() && c.es.trim(), `${r.version}: every change in English and Spanish`);
}

(async () => {
  const created: any[] = [];
  const prisma: any = {
    notification: {
      findFirst: async ({ where }: any) => created.find((n) => n.type === where.type && n.metadata.version === where.metadata.equals) ?? null,
      createMany: async ({ data }: any) => { created.push(...data); return { count: data.length }; },
    },
    user: { findMany: async () => [{ id: 'a' }, { id: 'b' }] },
  };
  const svc = new ChangelogService(prisma);
  assert.equal(await svc.announceLatest(), 2, 'first boot: one notification per user');
  assert.equal(await svc.announceLatest(), 0, 'next boots: none');
  assert.equal(created[0].metadata.version, CHANGELOG[0].version);

  // Votes: one per user and change, 0 takes it back, unknown keys and values are refused.
  const rows = new Map<string, number>();
  const id = (w: any) => `${w.userId}|${w.changeKey}`;
  const votesPrisma: any = {
    changelogVote: {
      upsert: async ({ where, update, create }: any) => { const k = id(where.userId_changeKey); rows.set(k, rows.has(k) ? update.value : create.value); },
      deleteMany: async ({ where }: any) => { rows.delete(id(where)); },
      findMany: async ({ where }: any) => [...rows].filter(([k]) => k.startsWith(where.userId + '|')).map(([k, value]) => ({ changeKey: k.split('|')[1], value })),
      groupBy: async () => {
        const g = new Map<string, number>();
        for (const [k, v] of rows) { const gk = `${k.split('|')[1]}|${v}`; g.set(gk, (g.get(gk) ?? 0) + 1); }
        return [...g].map(([gk, n]) => ({ changeKey: gk.split('|')[0], value: Number(gk.split('|')[1]), _count: { _all: n } }));
      },
    },
  };
  const votes = new ChangelogService(votesPrisma);
  const key = `${CHANGELOG[0].version}#0`;
  await votes.vote('a', key, 1);
  await votes.vote('b', key, 1);
  let r = await votes.vote('a', key, -1);
  assert.deepEqual(r.counts[key], { up: 1, down: 1 }, 'changing the vote replaces it');
  assert.equal(r.mine[key], -1);
  r = await votes.vote('a', key, 0);
  assert.deepEqual(r.counts[key], { up: 1, down: 0 });
  assert.equal(r.mine[key], undefined, '0 takes the vote back');
  for (const [k, v] of [['nope#0', 1], [`${CHANGELOG[0].version}#999`, 1], [key, 2], [key, '1'], [123, 1]] as const) {
    await assert.rejects(votes.vote('a', k, v), Error, `refused: ${k} ${v}`);
  }

  console.log('OK: changelog is well formed and each version is announced once.');
})().catch((e) => { console.error(e); process.exit(1); });
