import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AnilistService } from '../anilist/anilist.service';
import { KitsuService } from '../kitsu/kitsu.service';
import { anilistCoverUrl } from '../covers/covers.service';
import { MappingSource, Prisma } from '@prisma/client';
import { decodeHtmlEntities } from '../../common/text/decode-html-entities';
import { episodeRangeOrder, episodeRangeWhere, parseEpisodeRange, trackerEpisode } from './episode-range';
import { CommunityMappingService } from './community-mapping.service';

export type MappingsFilter = 'ALL' | 'APPROVED' | 'PENDING' | 'GLOBAL' | 'USER' | 'AUTO';
export interface MappingsPageQuery {
  page: number;
  limit: number;
  search: string;
  status: MappingsFilter;
}

const FILTERS: Record<MappingsFilter, Prisma.TitleMappingWhereInput> = {
  ALL: {},
  APPROVED: { isApproved: true },
  PENDING: { isApproved: false },
  GLOBAL: { isGlobal: true },
  USER: { isGlobal: false },
  // Made by the pipeline (AniList search or community consensus), not by hand: the automatic mapping log.
  AUTO: { isManual: false, source: { in: ['AUTO', 'COMMUNITY'] } },
};

/** Query string of the mappings lists, clamped (page >= 1, 1..100 per page, known filters). */
export function parseMappingsQuery(q: { page?: string; limit?: string; search?: string; status?: string }): MappingsPageQuery {
  const status = (q.status || 'ALL').toUpperCase() as MappingsFilter;
  return {
    page: Math.max(1, parseInt(q.page || '1', 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(q.limit || '25', 10) || 25)),
    search: (q.search || '').trim().slice(0, 100),
    status: status in FILTERS ? status : 'ALL',
  };
}

@Injectable()
export class MappingsService {
  private readonly logger = new Logger(MappingsService.name);

  constructor(
    private prisma: PrismaService,
    private anilistService: AnilistService,
    private kitsuService: KitsuService,
    private communityMappingService: CommunityMappingService,
  ) {}

  async getUserMappings(userId: string) {
    const mappings = await this.prisma.titleMapping.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });

    return mappings.map((m) => ({
      ...m,
      coverImage: m.anilistMediaId
        ? anilistCoverUrl(m.anilistMediaId, m.anilistTitle || m.plexTitle)
        : null,
    }));
  }

  async setManualMapping(
    userId: string,
    data: {
      mappingId?: string;
      plexTitle: string;
      plexSeason?: number;
      episodeStart?: number | null;
      episodeEnd?: number | null;
      /** None when the anime was only found on Kitsu and Kitsu does not know its AniList entry. */
      anilistMediaId?: number | null;
      anilistTitle: string;
      malMediaId?: number;
      malTitle?: string;
      kitsuMediaId?: number;
      kitsuTitle?: string;
      isGlobal?: boolean;
    },
    isAdmin = false,
  ) {
    const season = data.plexSeason !== undefined ? Number(data.plexSeason) : 1;
    const plexTitle = decodeHtmlEntities((data.plexTitle || '').trim());
    const parsed = parseEpisodeRange(data.episodeStart, data.episodeEnd);
    if (typeof parsed === 'string') throw new BadRequestException(parsed);
    let range = parsed;

    if (data.mappingId) {
      const existing = await this.prisma.titleMapping.findUnique({
        where: { id: data.mappingId },
      });

      if (!existing) {
        throw new NotFoundException('Mapping not found.');
      }
      // An editor that does not send the range (the admin's) keeps the one the mapping has.
      if (data.episodeStart === undefined && data.episodeEnd === undefined) {
        range = { episodeStart: existing.episodeStart, episodeEnd: existing.episodeEnd };
      }

      // If the mapping is global and the requester is not an admin, they cannot modify the global one.
      // Instead, a private variant is forked for their own account.
      if (existing.isGlobal && !isAdmin) {
        return this.prisma.titleMapping.upsert({
          where: {
            userId_plexTitle_plexSeason_episodeStart: {
              userId,
              plexTitle,
              plexSeason: season,
              episodeStart: range.episodeStart,
            },
          },
          update: {
            anilistMediaId: data.anilistMediaId || null,
            anilistTitle: data.anilistTitle,
            malMediaId: data.malMediaId || null,
            malTitle: data.malTitle || null,
            kitsuMediaId: data.kitsuMediaId || null,
            kitsuTitle: data.kitsuTitle || null,
            episodeStart: range.episodeStart,
            episodeEnd: range.episodeEnd,
            isApproved: true,
            isManual: true,
            isGlobal: false,
            source: MappingSource.MANUAL,
            confidenceScore: 1.0,
          },
          create: {
            userId,
            plexTitle,
            plexSeason: season,
            anilistMediaId: data.anilistMediaId || null,
            anilistTitle: data.anilistTitle,
            malMediaId: data.malMediaId || null,
            malTitle: data.malTitle || null,
            kitsuMediaId: data.kitsuMediaId || null,
            kitsuTitle: data.kitsuTitle || null,
            episodeStart: range.episodeStart,
            episodeEnd: range.episodeEnd,
            isApproved: true,
            isManual: true,
            isGlobal: false,
            source: MappingSource.MANUAL,
            confidenceScore: 1.0,
          },
        });
      }

      if (existing.userId !== userId && !isAdmin) {
        throw new ForbiddenException('You do not have permission to modify this mapping.');
      }

      // If the title or season changed, check whether another mapping already has that combination
      if (existing.plexTitle !== plexTitle || existing.plexSeason !== season || existing.episodeStart !== range.episodeStart) {
        const duplicate = await this.prisma.titleMapping.findFirst({
          where: {
            userId: existing.userId,
            plexTitle: { equals: plexTitle, mode: 'insensitive' },
            plexSeason: season,
            episodeStart: range.episodeStart,
            NOT: { id: data.mappingId },
          },
        });

        if (duplicate) {
          // If another one already existed for that combination, remove the previous duplicate
          await this.prisma.titleMapping.delete({ where: { id: duplicate.id } });
        }
      }

      return this.prisma.titleMapping.update({
        where: { id: data.mappingId },
        data: {
          plexTitle,
          plexSeason: season,
          anilistMediaId: data.anilistMediaId || null,
          anilistTitle: data.anilistTitle,
          malMediaId: data.malMediaId || null,
          malTitle: data.malTitle || null,
          kitsuMediaId: data.kitsuMediaId || null,
          kitsuTitle: data.kitsuTitle || null,
          episodeStart: range.episodeStart,
          episodeEnd: range.episodeEnd,
          isApproved: true,
          isManual: true,
          source: MappingSource.MANUAL,
          confidenceScore: 1.0,
        },
      });
    }

    return this.prisma.titleMapping.upsert({
      where: {
        userId_plexTitle_plexSeason_episodeStart: {
          userId,
          plexTitle,
          plexSeason: data.plexSeason || 1,
          episodeStart: range.episodeStart,
        },
      },
      update: {
        anilistMediaId: data.anilistMediaId || null,
        anilistTitle: data.anilistTitle,
        malMediaId: data.malMediaId || null,
        malTitle: data.malTitle || null,
        kitsuMediaId: data.kitsuMediaId || null,
        kitsuTitle: data.kitsuTitle || null,
        episodeStart: range.episodeStart,
        episodeEnd: range.episodeEnd,
        isApproved: true,
        isManual: true,
        source: MappingSource.MANUAL,
        confidenceScore: 1.0,
      },
      create: {
        userId,
        plexTitle,
        plexSeason: data.plexSeason || 1,
        anilistMediaId: data.anilistMediaId || null,
        anilistTitle: data.anilistTitle,
        malMediaId: data.malMediaId || null,
        malTitle: data.malTitle || null,
        kitsuMediaId: data.kitsuMediaId || null,
        kitsuTitle: data.kitsuTitle || null,
        episodeStart: range.episodeStart,
        episodeEnd: range.episodeEnd,
        isApproved: true,
        isManual: true,
        source: MappingSource.MANUAL,
        confidenceScore: 1.0,
      },
    });
  }

  async unlinkMapping(userId: string, mappingId: string, isAdmin = false) {
    const existing = await this.prisma.titleMapping.findUnique({
      where: { id: mappingId },
    });
    if (!existing) {
      throw new NotFoundException('Mapping not found.');
    }
    if (existing.isGlobal && !isAdmin) {
      throw new ForbiddenException('You do not have permission to delete an official global mapping.');
    }
    if (existing.userId !== userId && !isAdmin) {
      throw new ForbiddenException('You do not have permission to delete this mapping.');
    }
    return this.prisma.titleMapping.delete({
      where: { id: mappingId },
    });
  }

  async approveMapping(userId: string, mappingId: string, isAdmin = false) {
    const existing = await this.prisma.titleMapping.findUnique({
      where: { id: mappingId },
    });
    if (!existing) {
      throw new NotFoundException('Mapping not found.');
    }
    if (existing.isGlobal && !isAdmin) {
      throw new ForbiddenException('Only administrators can manage global mappings.');
    }
    if (existing.userId !== userId && !isAdmin) {
      throw new ForbiddenException('You do not have permission to approve this mapping.');
    }
    return this.prisma.titleMapping.update({
      where: { id: mappingId },
      data: { isApproved: true, confidenceScore: 1.0 },
    });
  }

  /** Every pending mapping of the user, approved at once (global ones stay the admins'). */
  async approveAllPending(userId: string) {
    const { count } = await this.prisma.titleMapping.updateMany({
      where: { userId, isApproved: false, isGlobal: false },
      data: { isApproved: true, confidenceScore: 1.0 },
    });
    return { approved: count };
  }

  async toggleGlobal(userId: string, mappingId: string, isAdmin: boolean) {
    if (!isAdmin) {
      throw new NotFoundException('Only administrators can manage global mappings.');
    }

    const mapping = await this.prisma.titleMapping.findUnique({
      where: { id: mappingId },
    });
    if (!mapping) throw new NotFoundException('Mapping not found.');

    return this.prisma.titleMapping.update({
      where: { id: mappingId },
      data: { isGlobal: !mapping.isGlobal },
    });
  }

  async getAdminMappingsPage(isAdmin: boolean, q: MappingsPageQuery) {
    if (!isAdmin) {
      throw new NotFoundException('Access restricted to administrators.');
    }
    return this.pageMappings({}, q);
  }

  /**
   * One page of mappings and the counts the tabs show, filtered by the database. The pages
   * used to receive every mapping (every user's, for the admin) and filter in the browser.
   * `scope.userId` limits it to one user; without it, it is the admin's view of everyone's,
   * where the search also matches the username and each row carries its owner.
   */
  async pageMappings(scope: { userId?: string }, q: MappingsPageQuery) {
    const base: Prisma.TitleMappingWhereInput = scope.userId ? { userId: scope.userId } : {};
    const contains = { contains: q.search, mode: 'insensitive' as const };
    const where: Prisma.TitleMappingWhereInput = {
      ...base,
      ...FILTERS[q.status],
      ...(q.search
        ? {
            OR: [
              { plexTitle: contains },
              { anilistTitle: contains },
              ...(scope.userId ? [] : [{ user: { username: contains } }]),
            ],
          }
        : {}),
    };
    const orderBy: Prisma.TitleMappingOrderByWithRelationInput[] = scope.userId
      ? [{ updatedAt: 'desc' }, { id: 'asc' }]
      : [{ isGlobal: 'desc' }, { updatedAt: 'desc' }, { id: 'asc' }];

    const [rows, total, all, approved, global, auto] = await this.prisma.$transaction([
      this.prisma.titleMapping.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        ...(scope.userId
          ? {}
          : { include: { user: { select: { id: true, username: true, email: true, avatarUrl: true, role: true } } } }),
      }),
      this.prisma.titleMapping.count({ where }),
      this.prisma.titleMapping.count({ where: base }),
      this.prisma.titleMapping.count({ where: { ...base, isApproved: true } }),
      this.prisma.titleMapping.count({ where: { ...base, isGlobal: true } }),
      this.prisma.titleMapping.count({ where: { ...base, ...FILTERS.AUTO } }),
    ]);

    return {
      items: rows.map((m) => ({
        ...m,
        coverImage: m.anilistMediaId ? anilistCoverUrl(m.anilistMediaId, m.anilistTitle || m.plexTitle) : null,
      })),
      total,
      page: q.page,
      limit: q.limit,
      counts: { all, approved, pending: all - approved, global, user: all - global, auto },
    };
  }

  /**
   * What a scrobble of this title would sync to, without writing anything: the same order as the
   * pipeline (scrobble-pipeline.service.ts, step 1) — the user's range, a split season with no
   * range for the episode, a global mapping, community consensus, then the AniList top match.
   * Keep both in step when the pipeline order changes.
   */
  async resolvePreview(userId: string, rawTitle: unknown, rawSeason: unknown, rawEpisode: unknown) {
    const title = typeof rawTitle === 'string' ? rawTitle.trim().slice(0, 200) : '';
    if (!title) throw new BadRequestException('A title is required.');
    const toPositive = (v: unknown) => {
      const n = v === undefined || v === '' ? 1 : Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 10000) throw new BadRequestException('Season and episode must be whole numbers from 1.');
      return n;
    };
    const season = toPositive(rawSeason);
    const episode = toPositive(rawEpisode);

    const sameSeason = { plexTitle: { equals: title, mode: 'insensitive' as const }, plexSeason: season };
    const fromMapping = (via: 'USER' | 'GLOBAL', m: any) => ({
      via,
      mappingId: m.id,
      anilistMediaId: m.anilistMediaId,
      anilistTitle: m.anilistTitle,
      malMediaId: m.malMediaId,
      trackerEpisode: trackerEpisode(episode, m),
      held: !m.isApproved,
    });

    const own = await this.prisma.titleMapping.findFirst({
      where: { userId, ...sameSeason, ...episodeRangeWhere(episode) },
      orderBy: episodeRangeOrder,
    });
    let result: any;
    if (own) result = fromMapping('USER', own);
    else if (await this.prisma.titleMapping.findFirst({ where: { userId, ...sameSeason }, select: { id: true } })) {
      result = { via: 'OUT_OF_RANGE', held: true };
    } else {
      const global = await this.prisma.titleMapping.findFirst({
        where: { isGlobal: true, ...sameSeason, ...episodeRangeWhere(episode) },
        orderBy: episodeRangeOrder,
      });
      if (global) result = fromMapping('GLOBAL', global);
    }

    if (!result) {
      const settings = await this.prisma.userSettings.findUnique({ where: { userId }, select: { autoApproveMappings: true } });
      // A new mapping (community or search) is held when the user approves mappings by hand.
      const held = !(settings?.autoApproveMappings ?? true);
      const consensus = await this.communityMappingService.findConsensus(title, season);
      if (consensus) {
        result = {
          via: 'COMMUNITY',
          anilistMediaId: consensus.anilistMediaId,
          anilistTitle: consensus.anilistTitle,
          malMediaId: consensus.malMediaId,
          trackerEpisode: episode,
          held,
        };
      } else {
        let match: any = null;
        try {
          match = (await this.anilistService.searchAnime(title, season))?.[0] ?? null;
        } catch (e: any) {
          this.logger.warn(`Resolve preview search failed for "${title}": ${e.message}`);
        }
        result = match
          ? {
              via: 'SEARCH',
              anilistMediaId: match.id,
              anilistTitle: match.title?.romaji || match.title?.english || match.title?.native || null,
              malMediaId: match.idMal || null,
              trackerEpisode: episode,
              held,
            }
          : { via: 'NONE', held: false };
      }
    }

    return {
      title,
      season,
      episode,
      ...result,
      coverImage: result.anilistMediaId ? anilistCoverUrl(result.anilistMediaId, result.anilistTitle || title) : null,
    };
  }

  async searchRemoteTitles(query: string, seasonNumber = 1) {
    let anilistResults: any[] = [];
    try {
      anilistResults = await this.anilistService.searchAnime(query, seasonNumber);
    } catch (e: any) {
      this.logger.warn(`AniList search error: ${e.message}`);
    }

    if (Array.isArray(anilistResults) && anilistResults.length > 0) {
      return anilistResults.map((item) => ({ ...item, source: 'anilist' }));
    }

    // Fall back to Kitsu if AniList is down, restricted (403) or returned no results
    this.logger.log(`Searching Kitsu as a fallback for "${query}"`);
    try {
      const kitsuItems = await this.kitsuService.searchAnime(query, 10);
      // `id` is the AniList id, as in AniList's own results: never the Kitsu id, which the mapping
      // would then store as AniList's (a Kitsu id as "AniList #51012", syncing nothing on AniList).
      return (kitsuItems || []).map((item) => ({
        id: item.anilistId,
        kitsuId: item.kitsuId,
        idMal: item.malId,
        title: {
          romaji: item.romajiTitle || item.title,
          english: item.englishTitle || item.title,
          native: item.title,
        },
        format: item.subtype || 'TV',
        episodes: item.episodesTotal,
        status: item.status,
        coverImage: {
          large: item.coverUrl,
          medium: item.coverUrl,
        },
        source: 'kitsu',
      }));
    } catch (err: any) {
      this.logger.error(`Error en fallback de Kitsu: ${err.message}`);
      return [];
    }
  }

  async importMappings(userId: string, items: any[], isAdmin = false) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestException('The file does not contain a valid list of mappings.');
    }

    let importedCount = 0;
    for (const item of items) {
      if (!item.plexTitle || !item.anilistMediaId) continue;
      const plexTitle = decodeHtmlEntities(String(item.plexTitle).trim());
      const plexSeason = Number(item.plexSeason) || 1;
      const anilistMediaId = Number(item.anilistMediaId);
      const anilistTitle = item.anilistTitle ? String(item.anilistTitle).trim() : plexTitle;
      const malMediaId = item.malMediaId ? Number(item.malMediaId) : null;
      const malTitle = item.malTitle ? String(item.malTitle).trim() : null;
      const isGlobal = isAdmin && Boolean(item.isGlobal);
      const range = parseEpisodeRange(item.episodeStart, item.episodeEnd);
      if (typeof range === 'string') continue;

      await this.prisma.titleMapping.upsert({
        where: {
          userId_plexTitle_plexSeason_episodeStart: {
            userId,
            plexTitle,
            plexSeason,
            episodeStart: range.episodeStart,
          },
        },
        update: {
          anilistMediaId,
          anilistTitle,
          malMediaId,
          malTitle,
          confidenceScore: 1.0,
          isApproved: true,
          isManual: true,
          isGlobal,
          source: MappingSource.IMPORT,
          episodeEnd: range.episodeEnd,
        },
        create: {
          userId,
          plexTitle,
          plexSeason,
          ...range,
          anilistMediaId,
          anilistTitle,
          malMediaId,
          malTitle,
          confidenceScore: 1.0,
          isApproved: true,
          isManual: true,
          isGlobal,
          source: MappingSource.IMPORT,
        },
      });
      importedCount++;
    }

    return {
      success: true,
      message: `Imported ${importedCount} mappings.`,
      importedCount,
    };
  }
}
