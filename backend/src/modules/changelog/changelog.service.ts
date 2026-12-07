import { BadRequestException, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CHANGELOG } from './changelog';

export const RELEASE_NOTIFICATION = 'RELEASE';

/** "<version>#<index>" of every change. shortcut: keyed by position, so never reorder a published release's changes. */
const CHANGE_KEYS = new Set(CHANGELOG.flatMap((r) => r.changes.map((_, i) => `${r.version}#${i}`)));

@Injectable()
export class ChangelogService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ChangelogService.name);

  constructor(private prisma: PrismaService) {}

  /** A deploy restarts the backend: the newest version is announced once, then never again. */
  async onApplicationBootstrap() {
    try {
      await this.announceLatest();
    } catch (e: any) {
      this.logger.warn(`Could not announce the latest version: ${e.message}`);
    }
  }

  async announceLatest(): Promise<number> {
    const latest = CHANGELOG[0];
    if (!latest) return 0;
    const already = await this.prisma.notification.findFirst({
      where: { type: RELEASE_NOTIFICATION, metadata: { path: ['version'], equals: latest.version } },
      select: { id: true },
    });
    if (already) return 0;

    // Suspended accounts and people who turned web notifications off get none.
    const users = await this.prisma.user.findMany({
      where: { OR: [{ settings: null }, { settings: { isSuspended: false, webNotifications: true } }] },
      select: { id: true },
    });
    if (users.length === 0) return 0;
    const { count } = await this.prisma.notification.createMany({
      data: users.map((u) => ({
        userId: u.id,
        type: RELEASE_NOTIFICATION,
        // Fallback text; the web composes it in the user's language from metadata.
        title: `SyncSekai was updated (${latest.version})`,
        message: `${latest.changes.length} changes. Open it to see what is new.`,
        metadata: { version: latest.version, changes: latest.changes.length },
      })),
    });
    this.logger.log(`Version ${latest.version} announced to ${count} users.`);
    return count;
  }

  /** The user's own vote per change and the totals of everyone, for the thumbs on /changelog. */
  async votes(userId: string) {
    const [mine, totals] = await Promise.all([
      this.prisma.changelogVote.findMany({ where: { userId }, select: { changeKey: true, value: true } }),
      this.prisma.changelogVote.groupBy({ by: ['changeKey', 'value'], _count: { _all: true } }),
    ]);
    const counts: Record<string, { up: number; down: number }> = {};
    for (const t of totals) {
      const c = (counts[t.changeKey] ??= { up: 0, down: 0 });
      if (t.value > 0) c.up += t._count._all;
      else c.down += t._count._all;
    }
    return { mine: Object.fromEntries(mine.map((v) => [v.changeKey, v.value])), counts };
  }

  /** 1 = like, -1 = dislike, 0 = take the vote back. Only keys of the changelog are accepted. */
  async vote(userId: string, key: unknown, value: unknown) {
    if (typeof key !== 'string' || !CHANGE_KEYS.has(key)) throw new BadRequestException('Unknown change.');
    if (value !== 1 && value !== -1 && value !== 0) throw new BadRequestException('The vote must be 1, -1 or 0.');
    if (value === 0) {
      await this.prisma.changelogVote.deleteMany({ where: { userId, changeKey: key } });
    } else {
      await this.prisma.changelogVote.upsert({
        where: { userId_changeKey: { userId, changeKey: key } },
        update: { value },
        create: { userId, changeKey: key, value },
      });
    }
    return this.votes(userId);
  }
}
