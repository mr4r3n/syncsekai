/**
 * Check that a tracker rejecting a user's login tells that user, once, and only that user.
 *
 *     npx ts-node -T scripts/check-reconnect-required.ts
 *
 * Runs the REAL helper (common/http/tracker-reauth.ts) and the REAL MalService with an in-memory
 * Prisma and MyAnimeList's answers faked (axios is replaced); it touches neither the database nor
 * the network.
 * - A 401 marks the connection (the connections hub turns the mark into the red dot on
 *   "Connections") and puts ONE notification in that user's bell; a second 401 adds nothing.
 * - A tracker that is down (AniList's outage is a 403, overload a 429, a 5xx, a timeout) is not a
 *   reason to tell anyone to reconnect.
 * - A user who turned web notifications off still gets the red dot, but no notification.
 * - Linking the account again clears the mark and removes the notice; another user's is untouched.
 */
import assert from 'node:assert/strict';
import axios from 'axios';
import { Logger } from '@nestjs/common';
import { AnimeProvider } from '@prisma/client';
import { flagReauthIfRejected, isRejectedToken, RECONNECT_REQUIRED } from '../src/common/http/tracker-reauth';
import { MalService } from '../src/modules/mal/mal.service';

Logger.overrideLogger(false);

// --- In-memory Prisma: only what the helper and MalService use. ---
let connections: any[] = [];
let notifications: any[] = [];
const settings: Record<string, any> = {};
const prisma: any = {
  animeConnection: {
    updateMany: async ({ where, data }: any) => {
      const hit = connections.filter((c) => c.userId === where.userId && c.provider === where.provider && c.isConnected === where.isConnected && c.reauthRequiredAt === where.reauthRequiredAt);
      hit.forEach((c) => Object.assign(c, data));
      return { count: hit.length };
    },
    findUnique: async ({ where }: any) => connections.find((c) => c.userId === where.userId_provider.userId && c.provider === where.userId_provider.provider) ?? null,
    upsert: async ({ where, update, create }: any) => {
      let c = connections.find((x) => x.userId === where.userId_provider.userId && x.provider === where.userId_provider.provider);
      if (c) Object.assign(c, update);
      else connections.push((c = { reauthRequiredAt: null, ...create }));
      return c;
    },
  },
  userSettings: { findUnique: async ({ where }: any) => settings[where.userId] ?? null },
  notification: {
    create: async ({ data }: any) => notifications.push(data),
    deleteMany: async ({ where }: any) => {
      const before = notifications.length;
      notifications = notifications.filter((n) => !(n.userId === where.userId && n.type === where.type && n.metadata.provider === where.metadata.equals));
      return { count: before - notifications.length };
    },
  },
};
const link = (userId: string, provider = AnimeProvider.MAL) => connections.push({ userId, provider, isConnected: true, reauthRequiredAt: null, encryptedAccessToken: 'x', remoteUserId: '1' });
const reset = () => {
  connections = [];
  notifications = [];
  for (const k of Object.keys(settings)) delete settings[k];
};
const rejected = () => Object.assign(new Error('Request failed with status code 401'), { response: { status: 401 } });
const failed = (status: number) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } });

async function main() {
  // 1. A 401 marks the connection and tells the user once.
  reset();
  link('alice');
  link('bob');
  assert.equal(await flagReauthIfRejected(prisma, 'alice', AnimeProvider.MAL, rejected()), true);
  assert.ok(connections.find((c) => c.userId === 'alice')!.reauthRequiredAt, 'alice\'s connection is marked');
  assert.equal(connections.find((c) => c.userId === 'bob')!.reauthRequiredAt, null, 'bob\'s is not');
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].userId, 'alice');
  assert.equal(notifications[0].type, RECONNECT_REQUIRED);
  assert.deepEqual(notifications[0].metadata, { provider: 'MAL' });
  await flagReauthIfRejected(prisma, 'alice', AnimeProvider.MAL, rejected());
  await flagReauthIfRejected(prisma, 'alice', AnimeProvider.MAL, new Error('Request failed with status code 401'));
  assert.equal(notifications.length, 1, 'a second rejection does not repeat the notice');

  // 2. A tracker that is down is nobody's fault to fix: nothing is marked or sent.
  reset();
  link('alice');
  for (const e of [failed(403), failed(429), failed(500), failed(503), new Error('timeout of 5000ms exceeded'), new Error('connect ECONNREFUSED'), 'oops', null]) {
    assert.equal(await flagReauthIfRejected(prisma, 'alice', AnimeProvider.ANILIST, e), false);
    assert.equal(isRejectedToken(e), false);
  }
  assert.equal(connections[0].reauthRequiredAt, null);
  assert.equal(notifications.length, 0);

  // 3. Web notifications off: the red dot still shows, the bell stays quiet.
  reset();
  link('carol');
  settings.carol = { webNotifications: false };
  await flagReauthIfRejected(prisma, 'carol', AnimeProvider.MAL, rejected());
  assert.ok(connections[0].reauthRequiredAt);
  assert.equal(notifications.length, 0);

  // 4. The real MalService: a rejected save marks the connection; linking again clears it and the notice.
  reset();
  link('dave');
  const mal = new MalService(prisma, { decrypt: () => 'token', encrypt: (s: string) => `enc:${s}` } as any, { get: () => '' } as any);
  (axios as any).put = async () => {
    throw rejected();
  };
  (axios as any).get = async () => ({ data: { num_episodes: 12, my_list_status: null } });
  const saved: any = await mal.updateProgress('dave', 99, undefined, 'dropped');
  assert.equal(saved.success, false);
  assert.ok(connections[0].reauthRequiredAt, 'the failed save marked the connection');
  assert.equal(notifications.length, 1, 'and told the user');
  link('erin');
  await flagReauthIfRejected(prisma, 'erin', AnimeProvider.MAL, rejected());
  assert.equal(notifications.length, 2);

  (axios as any).get = async () => ({ data: { name: 'dave', id: 7, picture: null } });
  await mal.connectToken('dave', 'fresh-token');
  const dave = connections.find((c) => c.userId === 'dave')!;
  assert.equal(dave.reauthRequiredAt, null, 'linking again clears the mark');
  assert.deepEqual(notifications.map((n) => n.userId), ['erin'], 'and removes only dave\'s notice');

  console.log('OK: a rejected token marks the connection and tells that user once; a tracker that is down tells nobody');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
