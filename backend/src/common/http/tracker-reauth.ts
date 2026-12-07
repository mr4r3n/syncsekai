import { AnimeProvider } from '@prisma/client';

const NAMES: Record<AnimeProvider, string> = {
  [AnimeProvider.ANILIST]: 'AniList',
  [AnimeProvider.MAL]: 'MyAnimeList',
  [AnimeProvider.KITSU]: 'Kitsu',
};

/** Notification type shown in the bell; frontend/src/lib/notifications.ts writes its text. */
export const RECONNECT_REQUIRED = 'RECONNECT_REQUIRED';

/**
 * True when the tracker rejected the saved login itself (HTTP 401): only the user can fix that, by
 * linking the account again. A tracker that is down answers something else (AniList's outage is a 403,
 * overload a 429 or a 5xx) and must not tell anyone to reconnect.
 */
export function isRejectedToken(error: unknown): boolean {
  const e = error as any;
  if (e?.response?.status === 401) return true;
  return /status code 401\b/.test(String(e?.message ?? e ?? ''));
}

/**
 * When a tracker rejected a user's login: marks the connection (the connections hub turns that into
 * the red dot on "Connections"), and puts one notification in the user's bell. Only the first rejection
 * does it: later ones find the mark already set, until the user links the account again.
 * Never throws: telling the user is a courtesy and must not break the sync that found the problem.
 *
 * @returns whether the error was a rejected token
 */
export async function flagReauthIfRejected(prisma: any, userId: string, provider: AnimeProvider, error: unknown): Promise<boolean> {
  if (!isRejectedToken(error)) return false;
  try {
    const marked = await prisma.animeConnection.updateMany({
      where: { userId, provider, isConnected: true, reauthRequiredAt: null },
      data: { reauthRequiredAt: new Date() },
    });
    if (marked.count === 0) return true; // already marked (or not linked): the user was told
    const settings = await prisma.userSettings.findUnique({ where: { userId }, select: { webNotifications: true } });
    if (settings?.webNotifications === false) return true; // the red dot still shows
    await prisma.notification.create({
      data: {
        userId,
        type: RECONNECT_REQUIRED,
        title: `Reconnect ${NAMES[provider]}`,
        message: `${NAMES[provider]} no longer accepts the saved login. Link the account again to keep syncing.`,
        metadata: { provider },
      },
    });
  } catch {
    // ponytail: a failed write here is not retried; the next rejected request marks it again.
  }
  return true;
}

/** The user linked the account again: the mark is already cleared by the upsert; drop the bell notice. */
export async function clearReauthNotice(prisma: any, userId: string, provider: AnimeProvider): Promise<void> {
  await prisma.notification
    .deleteMany({ where: { userId, type: RECONNECT_REQUIRED, metadata: { path: ['provider'], equals: provider } } })
    .catch(() => undefined);
}
