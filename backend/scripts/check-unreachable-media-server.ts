/**
 * Check that a media server nobody can reach never takes the backend down.
 *
 *     npx ts-node -T scripts/check-unreachable-media-server.ts
 *
 * A Plex server whose address is IPv6 is queried from a container without IPv6 route: the
 * operating system refuses the connection at once (ENETUNREACH). The backend's pinned address
 * lookup used to hand its answer to Node at once too, and Node, which expects that answer later
 * (as dns.lookup does), destroyed the half built TLS socket and emitted an error nobody listened
 * to: the whole process died, 25 times in 47 minutes in production (19 Oct 2026).
 *
 * - The lookup answers asynchronously, like dns.lookup.
 * - A request to an unreachable IPv6 address fails with an error the caller can catch, and the
 *   process lives (an unhandled 'error' event would end this script before it prints OK).
 */
import assert from 'node:assert/strict';
import axios from 'axios';
import { validateMediaServerTarget } from '../src/common/security/network-target';

process.on('uncaughtException', (e) => {
  console.error('the process would have died:', e);
  process.exit(1);
});

async function main() {
  // A public IPv6 address (Google), written as a literal so no DNS is needed.
  const target = await validateMediaServerTarget('https://[2607:f8b0:4005:80a::200e]:32400', 'PLEX');
  const lookup = (target.httpsAgent as any).options.lookup;

  let answered = false;
  lookup('host', {}, () => {
    answered = true;
  });
  assert.equal(answered, false, 'the lookup must not answer before returning (Node expects it later, like dns.lookup)');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(answered, true, 'and it does answer');

  let failure: any;
  await axios.get(`${target.url}/library/sections`, { httpsAgent: target.httpsAgent, timeout: 3000 }).catch((e) => (failure = e));
  assert.ok(failure, 'the request fails (there is no server)');
  await new Promise((r) => setTimeout(r, 200)); // the socket's own error would arrive now

  console.log('OK: an unreachable media server fails the request, never the process');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
