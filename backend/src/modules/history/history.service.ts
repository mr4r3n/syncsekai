import { Injectable, NotFoundException, ConflictException, BadGatewayException, BadRequestException, Logger } from '@nestjs/common';
import axios from 'axios';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { reencodeImage } from '../../common/security/image-file';
import { SyncStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AnilistService } from '../anilist/anilist.service';
import { MalService } from '../mal/mal.service';
import { KitsuService } from '../kitsu/kitsu.service';
import { CoversService, anilistCoverUrl } from '../covers/covers.service';
import { withTrackerPriority } from '../../common/http/tracker-gate';
import { episodeRangeOrder, episodeRangeWhere, trackerEpisode } from '../mappings/episode-range';
import { MediaInfo, mediaIdResolver, summarizeYear } from './year-summary';
import { renderStatsCard, statsCardPng } from './stats-card';
import { USERNAME_PATTERN } from '../../common/text/username';

@Injectable()
export class HistoryService {
  private readonly logger = new Logger(HistoryService.name);
  // shortcut: AniList data per anime in memory (genres, studio and length do not change); lost on restart.
  private readonly mediaInfo = new Map<number, MediaInfo>();
  // Rendered public cards, an hour each: an embedded image is asked for on every page view.
  private readonly cardCache = new Map<string, { svg: string; png?: Buffer; expiresAt: number }>();

  constructor(
    private prisma: PrismaService,
    private anilistService: AnilistService,
    private malService: MalService,
    private kitsuService: KitsuService,
    private coversService: CoversService,
  ) {}

  async getUserHistory(
    userId: string,
    page: number = 1,
    limit: number = 30,
    search: string = '',
  ) {
    const validPage = Math.max(1, Number(page) || 1);
    const validLimit = Math.min(100, Math.max(5, Number(limit) || 30));
    const skip = (validPage - 1) * validLimit;

    const whereClause: any = { userId };
    if (search && search.trim()) {
      whereClause.showTitle = { contains: search.trim(), mode: 'insensitive' };
    }

    const [total, history, mappings, plexConn, jellyfinConn] = await Promise.all([
      this.prisma.scrobbleHistory.count({ where: whereClause }),
      this.prisma.scrobbleHistory.findMany({
        where: whereClause,
        orderBy: { viewedAt: 'desc' },
        skip,
        take: validLimit,
      }),
      this.prisma.titleMapping.findMany({
        where: { userId },
      }),
      this.prisma.plexConnection.findUnique({
        where: { userId },
        select: { monitoredLibraries: true, serverName: true },
      }),
      this.prisma.jellyfinConnection.findUnique({
        where: { userId },
        select: { monitoredLibraries: true, serverName: true },
      }),
    ]);

    // A season split into episode ranges keeps every range, latest start first.
    const bySeason = new Map<string, typeof mappings>();
    for (const m of [...mappings].sort((a, b) => b.episodeStart - a.episodeStart)) {
      const key = `${m.plexTitle.toLowerCase().trim()}_${m.plexSeason || 1}`;
      bySeason.set(key, [...(bySeason.get(key) || []), m]);
    }
    const mappingMap = new Map<string, any>();
    for (const m of mappings) {
      if (!mappingMap.has(m.plexTitle.toLowerCase().trim())) {
        mappingMap.set(m.plexTitle.toLowerCase().trim(), m);
      }
    }

    const defaultLibrary = plexConn?.monitoredLibraries?.[0] || jellyfinConn?.monitoredLibraries?.[0] || 'Library';
    const defaultServerName = plexConn?.serverName || jellyfinConn?.serverName || 'Media server';

    // Hydrate covers using CoversService (cached on server disk)
    const items = await Promise.all(
      history.map(async (entry) => {
        const snap: any = entry.payloadSnapshot || {};
        const metadata: any = snap.Metadata || {};
        const season = entry.seasonNumber || 1;
        // A season with mappings only takes the range holding the episode (none = not mapped).
        const ranges = bySeason.get(`${entry.showTitle.toLowerCase().trim()}_${season}`);
        const mapping = ranges
          ? ranges.find((m) => m.episodeStart <= entry.episodeNumber && (m.episodeEnd == null || m.episodeEnd >= entry.episodeNumber))
          : mappingMap.get(entry.showTitle.toLowerCase().trim());
        const anilistMediaId = mapping?.anilistMediaId || null;
        const isMapped = Boolean(anilistMediaId || mapping?.malMediaId || mapping?.kitsuMediaId);

        // Obtain local cached cover or fetch and save on server disk
        let coverImage: string | null = null;
        if (anilistMediaId) {
          coverImage = anilistCoverUrl(anilistMediaId, entry.showTitle);
          if (!this.coversService.hasLocalCover(`al_${anilistMediaId}`)) {
            this.coversService.getOrFetchCover(entry.showTitle, anilistMediaId).catch(() => {});
          }
        } else {
          const titleKey = this.coversService.getTitleKey(entry.showTitle);
          coverImage =
            this.coversService.getLocalCoverUrl(titleKey) ||
            `/api/covers/${titleKey}?title=${encodeURIComponent(entry.showTitle)}`;
          if (!this.coversService.hasLocalCover(titleKey)) {
            this.coversService.getOrFetchCover(entry.showTitle, null).catch(() => {});
          }
        }

        const entrySource = entry.source || (snap.NotificationType || snap.ItemType ? 'JELLYFIN' : 'PLEX');
        const entryServer = entry.serverName || snap.Server?.title || snap.ServerName || defaultServerName;
        const entryLibrary = entry.libraryName || metadata.librarySectionTitle || snap.LibraryName || snap.librarySectionTitle || defaultLibrary;
        const episodeTitle = metadata.title || snap.Name || null;

        return {
          id: entry.id,
          showTitle: entry.showTitle,
          episodeNumber: entry.episodeNumber,
          seasonNumber: entry.seasonNumber || 1,
          viewPercentage: entry.viewPercentage,
          rating: entry.rating,
          source: entrySource,
          serverName: entryServer,
          librarySectionTitle: entryLibrary,
          anilistStatus: entry.anilistStatus,
          malStatus: entry.malStatus,
          kitsuStatus: entry.kitsuStatus,
          errorMessage: entry.errorMessage,
          viewedAt: entry.viewedAt,
          createdAt: entry.createdAt,
          episodeTitle,
          coverImage,
          anilistMediaId,
          anilistTitle: mapping?.anilistTitle || entry.showTitle,
          isMapped,
        };
      }),
    );

    const totalPages = Math.ceil(total / validLimit) || 1;

    return {
      items,
      total,
      page: validPage,
      totalPages,
      limit: validLimit,
    };
  }

  /** A sync in the trackers' queue, waiting at most 30 s: someone is waiting for the answer. */
  deleteAndRevert(userId: string, historyId: string) {
    return withTrackerPriority('sync', () => this.revertEverywhere(userId, historyId), 30_000);
  }

  private async revertEverywhere(userId: string, historyId: string) {
    const entry = await this.prisma.scrobbleHistory.findFirst({
      where: { id: historyId, userId },
    });

    if (!entry) throw new NotFoundException('History entry not found.');
    // Its sync is still queued: undone now, it would be sent to the trackers again right after.
    if ([entry.anilistStatus, entry.malStatus, entry.kitsuStatus].includes(SyncStatus.SYNCING)) {
      throw new ConflictException('Still syncing with the trackers: undo it once it has finished.');
    }

    // 1. Robust title mapping (multi-level: user -> user any season -> global -> AniList search)
    let mapping = await this.prisma.titleMapping.findFirst({
      where: {
        userId,
        plexTitle: { equals: entry.showTitle, mode: 'insensitive' },
        plexSeason: entry.seasonNumber || 1,
        ...episodeRangeWhere(entry.episodeNumber),
      },
      orderBy: episodeRangeOrder,
    });

    if (!mapping) {
      mapping = await this.prisma.titleMapping.findFirst({
        where: {
          userId,
          plexTitle: { equals: entry.showTitle, mode: 'insensitive' },
        },
      });
    }

    if (!mapping) {
      mapping = await this.prisma.titleMapping.findFirst({
        where: {
          isGlobal: true,
          plexTitle: { equals: entry.showTitle, mode: 'insensitive' },
          plexSeason: entry.seasonNumber || 1,
          ...episodeRangeWhere(entry.episodeNumber),
        },
        orderBy: episodeRangeOrder,
      });
    }

    if (!mapping) {
      mapping = await this.prisma.titleMapping.findFirst({
        where: {
          isGlobal: true,
          plexTitle: { equals: entry.showTitle, mode: 'insensitive' },
        },
      });
    }

    let anilistMediaId = mapping?.anilistMediaId || null;
    let malMediaId = mapping?.malMediaId || null;

    // Fallback: with no stored mapping, resolve the id by searching AniList
    if (!anilistMediaId) {
      try {
        const searchResults = await this.anilistService.searchAnime(entry.showTitle, entry.seasonNumber || 1);
        if (searchResults && searchResults.length > 0) {
          const match = searchResults[0];
          anilistMediaId = match.id;
          malMediaId = match.idMal || null;
        }
      } catch (e: any) {
        this.logger.warn(`Could not resolve the AniList ID to revert "${entry.showTitle}": ${e.message}`);
      }
    }

    // 2. Work out which episode to revert to on AniList and MAL
    // Highest episode the user still has in the remaining history (excluding the one being deleted)
    const remainingHistory = await this.prisma.scrobbleHistory.findFirst({
      where: {
        userId,
        showTitle: { equals: entry.showTitle, mode: 'insensitive' },
        seasonNumber: entry.seasonNumber || 1,
        id: { not: entry.id },
        // Only this mapping's range: another range of the season is another anime.
        ...(mapping
          ? { episodeNumber: { gte: mapping.episodeStart, ...(mapping.episodeEnd ? { lte: mapping.episodeEnd } : {}) } }
          : {}),
      },
      orderBy: { episodeNumber: 'desc' },
    });

    // In the tracker's numbering: episode 14 of a "13-" range is episode 2 there.
    const targetEpisode = Math.max(
      0,
      trackerEpisode(remainingHistory ? remainingHistory.episodeNumber : entry.episodeNumber - 1, mapping),
    );

    const revertErrors: string[] = [];
    // A tracker this row was never synced to (failed or skipped) has nothing of it to take back:
    // trying is still worth it, but its failure must not keep the row from being deleted.
    const failIfSynced = (status: SyncStatus, message: string) => {
      if (status === SyncStatus.FAILED || status === SyncStatus.SKIPPED) {
        this.logger.warn(`Revert on a tracker the row never reached, ignored: ${message}`);
      } else {
        revertErrors.push(message);
      }
    };

    // 3. Revert on AniList
    if (anilistMediaId) {
      try {
        if (targetEpisode === 0) {
          const alRes = await this.anilistService.deleteMediaListEntry(userId, anilistMediaId);
          if (!alRes?.success && alRes?.reason) {
            this.logger.warn(`AniList deleteMediaListEntry result: ${alRes.reason}`);
          }
        } else {
          const alRes = await this.anilistService.updateProgress(
            userId,
            anilistMediaId,
            targetEpisode,
            'CURRENT',
          );
          if (!alRes?.success && alRes?.error) {
            failIfSynced(entry.anilistStatus, `AniList: ${alRes.error || alRes.reason}`);
          } else {
            // Delete any feed post ("Watched episode X") created by the revert update
            await this.anilistService.deleteRecentActivityForMedia(userId, anilistMediaId).catch(() => {});
          }
        }
        this.logger.log(`AniList revert done for @${userId}: "${entry.showTitle}" (ID ${anilistMediaId}) -> Ep. ${targetEpisode}`);
      } catch (e: any) {
        this.logger.error(`Error reverting AniList for "${entry.showTitle}": ${e.message}`);
        failIfSynced(entry.anilistStatus, `AniList: ${e.message}`);
      }
    }

    // 4. Revert on MyAnimeList
    if (malMediaId) {
      try {
        if (targetEpisode === 0) {
          const malRes = await this.malService.deleteListEntry(userId, malMediaId);
          if (!malRes?.success && malRes?.error) {
            failIfSynced(entry.malStatus, `MAL: ${malRes.error}`);
          }
        } else {
          const malRes = await this.malService.updateProgress(
            userId,
            malMediaId,
            targetEpisode,
            'watching',
            undefined,
            'revert',
          );
          if (!malRes?.success && malRes?.error) {
            failIfSynced(entry.malStatus, `MAL: ${malRes.error}`);
          }
        }
        this.logger.log(`MAL revert done for @${userId}: "${entry.showTitle}" (MAL ID ${malMediaId}) -> Ep. ${targetEpisode}`);
      } catch (e: any) {
        this.logger.error(`Error reverting MAL for "${entry.showTitle}": ${e.message}`);
        failIfSynced(entry.malStatus, `MAL: ${e.message}`);
      }
    }

    // 4.5 Revert on Kitsu
    const kitsuMediaId = mapping?.kitsuMediaId;
    if (kitsuMediaId) {
      try {
        if (targetEpisode === 0) {
          const kitsuRes = await this.kitsuService.deleteLibraryEntry(userId, kitsuMediaId);
          if (!kitsuRes?.success && kitsuRes?.message !== 'Kitsu is not connected for this user.') {
            failIfSynced(entry.kitsuStatus, `Kitsu: ${kitsuRes.message}`);
          }
        } else {
          const kitsuRes = await this.kitsuService.updateProgress(
            userId,
            kitsuMediaId,
            targetEpisode,
            'current',
            undefined,
            true,
            'revert',
          );
          if (!kitsuRes?.success && kitsuRes?.message !== 'Kitsu is not connected for this user.') {
            failIfSynced(entry.kitsuStatus, `Kitsu: ${kitsuRes.message}`);
          }
        }
        this.logger.log(`Kitsu revert done for @${userId}: "${entry.showTitle}" (Kitsu ID ${kitsuMediaId}) -> Ep. ${targetEpisode}`);
      } catch (e: any) {
        this.logger.error(`Error reverting Kitsu for "${entry.showTitle}": ${e.message}`);
        failIfSynced(entry.kitsuStatus, `Kitsu: ${e.message}`);
      }
    }

    // 5. Delete the local history entry ONLY if no tracker returned an error
    if (revertErrors.length > 0) {
      this.logger.warn(
        `Local history entry (${entry.id}) not deleted because of remote revert errors: ${revertErrors.join(', ')}`,
      );
      // An error status, so the page never reports as undone what a tracker still has.
      throw new BadGatewayException(`Could not revert on these trackers: ${revertErrors.join(', ')}. The local record was kept.`);
    }

    await this.prisma.scrobbleHistory.delete({
      where: { id: entry.id },
    });

    // 6. Record the event in AuditLog
    await this.prisma.auditLog.create({
      data: {
        level: 'INFO',
        service: 'HISTORY_REVERT',
        message: `History revert @${userId}: "${entry.showTitle} Ep. ${entry.episodeNumber}" deleted (progress set to Ep. ${targetEpisode})`,
        details: {
          showTitle: entry.showTitle,
          revertedFromEpisode: entry.episodeNumber,
          revertedToEpisode: targetEpisode,
          anilistMediaId,
          malMediaId,
          kitsuMediaId,
          errors: null,
        },
      },
    }).catch(() => {});

    return {
      success: true,
      message: `"${entry.showTitle} Ep. ${entry.episodeNumber}" deleted and reverted to Ep. ${targetEpisode} on your trackers.`,
    };
  }

  /**
   * Real summary of an account's history.
   *
   * Every figure here is counted against the database; with an empty account
   * they are zero or null, never placeholder numbers. What cannot be counted
   * (the real latency of each submission, which is not stored) is not made up:
   * it is not returned.
   */
  async getStatsSummary(userId: string) {
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const [total, successful, thisMonth, previousMonth, byTracker, rows] = await Promise.all([
      this.prisma.scrobbleHistory.count({ where: { userId } }),
      this.prisma.scrobbleHistory.count({
        where: {
          userId,
          OR: [
            { anilistStatus: 'SUCCESS' },
            { malStatus: 'SUCCESS' },
            { kitsuStatus: 'SUCCESS' },
          ],
        },
      }),
      this.prisma.scrobbleHistory.count({
        where: { userId, viewedAt: { gte: currentMonthStart } },
      }),
      this.prisma.scrobbleHistory.count({
        where: { userId, viewedAt: { gte: previousMonthStart, lt: currentMonthStart } },
      }),
      Promise.all([
        this.prisma.scrobbleHistory.count({ where: { userId, anilistStatus: 'SUCCESS' } }),
        this.prisma.scrobbleHistory.count({ where: { userId, malStatus: 'SUCCESS' } }),
        this.prisma.scrobbleHistory.count({ where: { userId, kitsuStatus: 'SUCCESS' } }),
      ]),
      this.prisma.scrobbleHistory.findMany({
        where: { userId },
        select: { showTitle: true, seasonNumber: true, episodeNumber: true, viewedAt: true },
      }),
    ]);

    // Distinct episodes: two plays of the same episode are one episode.
    const episodes = new Set(
      rows.map((f) => `${f.showTitle}|${f.seasonNumber ?? 1}|${f.episodeNumber ?? 0}`),
    ).size;

    // Change against last month. Without a previous month there is nothing to compare.
    const monthlyChange =
      previousMonth > 0 ? Math.round(((thisMonth - previousMonth) / previousMonth) * 100) : null;

    const [okAnilist, okMal, okKitsu] = byTracker;
    const trackerSum = okAnilist + okMal + okKitsu;
    const candidates = [
      { name: 'AniList', submissions: okAnilist },
      { name: 'MyAnimeList', submissions: okMal },
      { name: 'Kitsu', submissions: okKitsu },
    ].sort((a, b) => b.submissions - a.submissions);
    const principal =
      trackerSum > 0 && candidates[0].submissions > 0
        ? {
            name: candidates[0].name,
            percentage: Math.round((candidates[0].submissions / trackerSum) * 100),
          }
        : null;

    // Most active slot: the hour with the most plays and the next one.
    let activeSlot: { from: number; to: number } | null = null;
    if (rows.length > 0) {
      const byHour = new Array(24).fill(0);
      for (const f of rows) byHour[new Date(f.viewedAt).getHours()]++;
      let best = 0;
      for (let h = 0; h < 24; h++) {
        const timeWindow = byHour[h] + byHour[(h + 1) % 24];
        if (timeWindow > byHour[best] + byHour[(best + 1) % 24]) best = h;
      }
      if (byHour[best] > 0) activeSlot = { from: best, to: (best + 2) % 24 };
    }

    return {
      total,
      successful,
      // Without submissions there is no rate: null, and the screen shows a dash.
      successRate: total > 0 ? Number(((successful / total) * 100).toFixed(1)) : null,
      episodes,
      thisMonth,
      previousMonth,
      monthlyChange,
      topTracker: principal,
      activeSlot,
    };
  }

  /** Year in review (Wrapped): what the user watched in a calendar year (UTC). */
  /** What the user watched in one year, or in their whole history with `year=all`, from their own sync history. */
  async getYearSummary(userId: string, yearParam?: string) {
    const currentYear = new Date().getUTCFullYear();
    const all = yearParam === 'all';
    const year = all || !yearParam ? currentYear : Number(yearParam);
    if (!Number.isInteger(year) || year < 2000 || year > currentYear) throw new BadRequestException('Invalid year.');
    const range = all ? undefined : { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) };

    const [summary, oldest, rated, favorites] = await Promise.all([
      this.summarize(userId, year, range),
      this.prisma.scrobbleHistory.findFirst({ where: { userId }, orderBy: { viewedAt: 'asc' }, select: { viewedAt: true } }),
      this.prisma.scrobbleHistory.aggregate({
        where: { userId, rating: { gt: 0 }, ...(range ? { viewedAt: range } : {}) },
        _avg: { rating: true },
        _count: { rating: true },
      }),
      this.prisma.userFavorite.count({ where: { userId } }),
    ]);
    const firstYear = oldest ? oldest.viewedAt.getUTCFullYear() : currentYear;
    return {
      ...summary,
      // Banners are served (and saved on first view) by our own covers endpoint, not hotlinked from AniList.
      topAnime: summary.topAnime.map((a) => ({
        ...a,
        // Without AniList data, the cover found by title (the covers endpoint looks it up on first view).
        cover: a.cover ?? `/api/covers/${this.coversService.getTitleKey(a.title)}?title=${encodeURIComponent(a.title)}`,
        banner: a.banner && a.mediaId ? `/api/covers/banners/${a.mediaId}?src=${encodeURIComponent(a.banner)}` : null,
      })),
      all,
      years: Array.from({ length: currentYear - firstYear + 1 }, (_, i) => currentYear - i),
      // Without any rating there is no mean: null, and the screen shows a dash.
      meanScore: rated._count.rating ? Math.round(rated._avg.rating! * 10) / 10 : null,
      ratedCount: rated._count.rating,
      favorites,
      /** Where the period starts: the first sync ever, or 1 January of the year. */
      since: all ? oldest?.viewedAt.toISOString().slice(0, 10) ?? null : `${year}-01-01`,
    };
  }

  /** The user's own card image (the Profile banner), for the user only. */
  async getStatsCardImage(userId: string): Promise<Buffer> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { statsCardImage: true } });
    if (!user?.statsCardImage) throw new NotFoundException();
    try {
      return await fs.promises.readFile(path.join(CARD_IMAGE_DIR, path.basename(user.statsCardImage)));
    } catch {
      throw new NotFoundException();
    }
  }

  /** Summary of the user's history, optionally limited to a range of viewedAt. */
  private async summarize(userId: string, year: number, viewedAt?: { gte: Date; lt?: Date }) {
    const [rows, mappings] = await Promise.all([
      this.prisma.scrobbleHistory.findMany({
        where: { userId, ...(viewedAt ? { viewedAt } : {}) },
        select: { showTitle: true, seasonNumber: true, episodeNumber: true, viewedAt: true },
      }),
      this.prisma.titleMapping.findMany({
        where: { anilistMediaId: { not: null }, OR: [{ userId }, { isGlobal: true, isApproved: true }] },
        select: { plexTitle: true, plexSeason: true, episodeStart: true, episodeEnd: true, anilistMediaId: true, isGlobal: true },
      }),
    ]);
    const mediaIdOf = mediaIdResolver(mappings);
    await this.loadMediaInfo([...new Set(rows.map(mediaIdOf).filter((id): id is number => id != null))]);
    return summarizeYear(year, rows, mediaIdOf, this.mediaInfo);
  }

  /** Genres, main studio, episode length, title and banner from AniList, 50 anime per request; what fails is just left out. */
  private async loadMediaInfo(ids: number[]) {
    const missing = ids.filter((id) => !this.mediaInfo.has(id));
    const query = `query ($ids: [Int]) { Page(page: 1, perPage: 50) { media(id_in: $ids, type: ANIME) {
      id duration genres bannerImage format episodes seasonYear averageScore title { romaji english } studios(isMain: true) { nodes { name } } } } }`;
    for (let i = 0; i < missing.length; i += 50) {
      try {
        const res = await withTrackerPriority(
          'interactive',
          () =>
            axios.post(
              'https://graphql.anilist.co',
              { query, variables: { ids: missing.slice(i, i + 50) } },
              { headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, timeout: 10_000 },
            ),
          15_000,
        );
        for (const m of res.data?.data?.Page?.media || []) {
          const title = m.title?.english || m.title?.romaji || `AniList ${m.id}`;
          this.mediaInfo.set(m.id, {
            title,
            genres: m.genres || [],
            studio: m.studios?.nodes?.[0]?.name || null,
            duration: m.duration || null,
            cover: anilistCoverUrl(m.id, title),
            banner: m.bannerImage || null,
            format: m.format || null,
            totalEpisodes: m.episodes || null,
            seasonYear: m.seasonYear || null,
            averageScore: m.averageScore || null,
          });
        }
      } catch (e: any) {
        this.logger.warn(`Year summary: AniList data unavailable (${e.message})`);
      }
    }
  }

  /** Public stats card: off unless the user switches it on. Switching off kills the old link for good. */
  async getStatsCard(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, statsCardId: true, statsCardBackground: true, statsCardImage: true, statsCardImagePosition: true },
    });
    return {
      id: user?.statsCardId ?? null,
      username: user?.username ?? '',
      background: user?.statsCardBackground ?? 'anime',
      hasImage: !!user?.statsCardImage,
      imagePosition: user?.statsCardImagePosition ?? 50,
    };
  }

  /** Vertical framing of the user's own image (0 = top, 100 = bottom), used by the banner and the card. */
  async setStatsCardImagePosition(userId: string, position: unknown) {
    if (typeof position !== 'number' || !Number.isFinite(position)) throw new BadRequestException('Invalid position.');
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { statsCardImagePosition: Math.round(Math.min(100, Math.max(0, position))) },
      select: { statsCardId: true },
    });
    this.forgetCard(user.statsCardId);
    return this.getStatsCard(userId);
  }

  async setStatsCard(userId: string, enabled: boolean) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { statsCardId: true } });
    if (!user) throw new NotFoundException();
    this.forgetCard(user.statsCardId);
    const id = enabled ? user.statsCardId ?? randomBytes(12).toString('base64url') : null;
    await this.prisma.user.update({ where: { id: userId }, data: { statsCardId: id } });
    return this.getStatsCard(userId);
  }

  async setStatsCardBackground(userId: string, background: unknown) {
    if (background !== 'anime' && background !== 'custom' && background !== 'none') throw new BadRequestException('Invalid background.');
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { statsCardId: true, statsCardImage: true } });
    if (!user) throw new NotFoundException();
    if (background === 'custom' && !user.statsCardImage) throw new BadRequestException('Upload an image first.');
    await this.prisma.user.update({ where: { id: userId }, data: { statsCardBackground: background } });
    this.forgetCard(user.statsCardId);
    return this.getStatsCard(userId);
  }

  /** The card's own background: re-encoded like avatars (header check, sharp, WebP), and the previous one deleted. */
  async uploadStatsCardImage(userId: string, file: Buffer) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { statsCardId: true, statsCardImage: true } });
    if (!user) throw new NotFoundException();
    fs.mkdirSync(CARD_IMAGE_DIR, { recursive: true });
    const filename = `card_${userId}_${Date.now()}.webp`;
    // The whole picture is kept (only scaled down): the banner and the card crop it at the height the user drags to.
    await reencodeImage(file, path.join(CARD_IMAGE_DIR, filename), 1920, 1080, 'inside');
    if (user.statsCardImage) fs.rmSync(path.join(CARD_IMAGE_DIR, path.basename(user.statsCardImage)), { force: true });
    await this.prisma.user.update({ where: { id: userId }, data: { statsCardImage: filename, statsCardBackground: 'custom', statsCardImagePosition: 50 } });
    this.forgetCard(user.statsCardId);
    return this.getStatsCard(userId);
  }

  private forgetCard(cardId: string | null) {
    if (cardId) for (const key of [...this.cardCache.keys()]) if (key.startsWith(`${cardId}|`)) this.cardCache.delete(key);
  }

  /** The public card of a username (any case), or null when it does not exist, is off or the account is suspended. */
  async findStatsCardOwner(username: string): Promise<{ username: string; cardId: string } | null> {
    if (!USERNAME_PATTERN.test(username)) return null;
    const user = await this.prisma.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' }, statsCardId: { not: null } },
      select: { username: true, statsCardId: true, settings: { select: { isSuspended: true } } },
    });
    return user?.statsCardId && !user.settings?.isSuspended ? { username: user.username, cardId: user.statsCardId } : null;
  }

  /** The same card as a PNG, converted once per cached SVG. */
  async renderStatsCardPng(cardId: string, lang: 'en' | 'es') {
    const svg = await this.renderStatsCard(cardId, lang);
    const entry = this.cardCache.get(`${cardId}|${lang}`);
    if (entry?.png) return entry.png;
    const png = await statsCardPng(svg);
    if (entry) entry.png = png;
    return png;
  }

  async renderStatsCard(cardId: string, lang: 'en' | 'es') {
    const key = `${cardId}|${lang}`;
    const cached = this.cardCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.svg;

    const user = await this.prisma.user.findUnique({
      where: { statsCardId: cardId },
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        statsCardBackground: true,
        statsCardImage: true,
        statsCardImagePosition: true,
        settings: { select: { isSuspended: true } },
      },
    });
    if (!user || user.settings?.isSuspended) throw new NotFoundException();

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [month, total] = await Promise.all([
      this.summarize(user.id, now.getUTCFullYear(), { gte: monthStart }),
      this.summarize(user.id, now.getUTCFullYear()),
    ]);
    const fav = month.topAnime[0];
    const favInfo = fav?.mediaId ? this.mediaInfo.get(fav.mediaId) : undefined;

    let background: string | null = null;
    if (user.statsCardBackground === 'custom' && user.statsCardImage) {
      background = await imageDataUri(path.join(CARD_IMAGE_DIR, path.basename(user.statsCardImage)), 640, 230, 0, user.statsCardImagePosition);
    } else if (user.statsCardBackground === 'anime' && fav?.mediaId) {
      background =
        (favInfo?.banner && (await imageDataUri(await this.coversService.saveBanner(fav.mediaId, favInfo.banner), 640, 230))) ||
        (await imageDataUri(this.coversService.getFilePath(`al_${fav.mediaId}`), 640, 230, 6));
    }

    const svg = renderStatsCard(
      {
        username: user.username,
        avatar: await imageDataUri(localAvatarPath(user.avatarUrl), 128, 128),
        background,
        month: monthStart,
        monthEpisodes: month.episodes,
        monthMinutes: month.minutes,
        totalEpisodes: total.episodes,
        totalShows: total.shows,
        favorite: fav
          ? { title: fav.title, cover: fav.mediaId ? await imageDataUri(this.coversService.getFilePath(`al_${fav.mediaId}`), 152, 216) : null }
          : null,
      },
      lang,
    );
    this.cardCache.set(key, { svg, expiresAt: Date.now() + 3_600_000 });
    return svg;
  }

  async getViewingHeatmap(userId: string) {
    const scrobbles = await this.prisma.scrobbleHistory.findMany({
      where: { userId },
      select: { viewedAt: true },
      orderBy: { viewedAt: 'asc' },
    });

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const todayStr = now.toISOString().slice(0, 10);

    const dayCounts = new Map<string, number>();
    for (const s of scrobbles) {
      if (!s.viewedAt) continue;
      const dStr = s.viewedAt.toISOString().slice(0, 10);
      dayCounts.set(dStr, (dayCounts.get(dStr) || 0) + 1);
    }

    let startYear = currentYear;
    let startMonth = Math.max(0, currentMonth - 5);

    if (scrobbles.length > 0) {
      const firstDate = scrobbles[0].viewedAt;
      if (firstDate.getFullYear() < startYear || (firstDate.getFullYear() === startYear && firstDate.getMonth() < startMonth)) {
        startYear = firstDate.getFullYear();
        startMonth = firstDate.getMonth();
      }
    }

    const months: any[] = [];
    let y = startYear;
    let m = startMonth;

    while (y < currentYear || (y === currentYear && m <= currentMonth)) {
      const isCurrent = y === currentYear && m === currentMonth;
      const daysCount = new Date(y, m + 1, 0).getDate();
      let monthTotal = 0;
      let firstActiveDayInMonth = 1;
      let hasActiveDay = false;

      const days: any[] = [];
      for (let d = 1; d <= daysCount; d++) {
        const mPad = String(m + 1).padStart(2, '0');
        const dPad = String(d).padStart(2, '0');
        const dateStr = `${y}-${mPad}-${dPad}`;

        const isToday = dateStr === todayStr;
        const isFuture = dateStr > todayStr;
        const count = dayCounts.get(dateStr) || 0;
        monthTotal += count;

        if (count > 0 && !hasActiveDay) {
          firstActiveDayInMonth = d;
          hasActiveDay = true;
        }

        let tier = 0;
        if (count > 0) {
          if (count <= 2) tier = 1;
          else if (count <= 4) tier = 2;
          else if (count <= 6) tier = 3;
          else tier = 4;
        }

        days.push({
          day: d,
          date: dateStr,
          count,
          tier,
          isToday,
          isFuture,
        });
      }

      months.push({
        year: y,
        month: m,
        totalScrobbles: monthTotal,
        daysCount,
        firstActiveDay: hasActiveDay ? firstActiveDayInMonth : 1,
        isCurrent,
        days,
      });

      m++;
      if (m > 11) {
        m = 0;
        y++;
      }
    }

    const activeDates = Array.from(dayCounts.keys()).sort();
    let currentStreak = 0;
    let bestStreak = 0;
    let tempStreak = 0;
    let prevDate: Date | null = null;

    for (const dStr of activeDates) {
      const d = new Date(dStr + 'T00:00:00Z');
      if (prevDate) {
        const diffDays = Math.round((d.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          tempStreak++;
        } else if (diffDays > 1) {
          tempStreak = 1;
        }
      } else {
        tempStreak = 1;
      }
      if (tempStreak > bestStreak) bestStreak = tempStreak;
      prevDate = d;
    }

    if (activeDates.length > 0) {
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const lastActive = activeDates[activeDates.length - 1];
      if (lastActive === todayStr || lastActive === yesterday) {
        currentStreak = tempStreak;
      }
    }

    const earliestRecordDate = scrobbles.length > 0 ? scrobbles[0].viewedAt.toISOString().slice(0, 10) : todayStr;
    const latestRecordDate = todayStr;

    return {
      months,
      totalScrobbles: scrobbles.length,
      currentStreak,
      bestStreak,
      earliestRecordDate,
      latestRecordDate,
    };
  }
}

const CARD_IMAGE_DIR = path.join(process.cwd(), 'uploads', 'cards');

/** The file behind an avatar the user uploaded or picked from the site's presets; null for Google/Discord ones (not ours to fetch). */
function localAvatarPath(url: string | null): string | null {
  if (!url?.startsWith('/api/auth/avatar/')) return null;
  const preset = url.startsWith('/api/auth/avatar/preset/');
  return path.join(process.cwd(), 'uploads', preset ? 'avatars-preset' : 'avatars', path.basename(url.split('?')[0]));
}

/**
 * A local image, resized to fit the card, as a data: URI; null if it is missing or unreadable.
 * With posY (0–100) a taller image is cropped at that height instead of the middle.
 */
async function imageDataUri(file: string | null, width: number, height: number, blur = 0, posY?: number): Promise<string | null> {
  if (!file || !fs.existsSync(file)) return null;
  try {
    const open = () => sharp(file, { limitInputPixels: 25_000_000 });
    let img = open().resize(width, height, { fit: 'cover' });
    if (posY != null) {
      const meta = await open().metadata();
      const scaledHeight = meta.width && meta.height ? Math.round((meta.height * width) / meta.width) : 0;
      if (scaledHeight > height) {
        img = open().resize({ width }).extract({ left: 0, top: Math.round(((scaledHeight - height) * posY) / 100), width, height });
      }
    }
    if (blur) img = img.blur(blur);
    // JPEG, not WebP: librsvg, which draws the PNG version of the card, cannot decode WebP.
    return `data:image/jpeg;base64,${(await img.jpeg({ quality: 78, mozjpeg: true }).toBuffer()).toString('base64')}`;
  } catch {
    return null;
  }
}

