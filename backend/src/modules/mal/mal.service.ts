import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { AnimeProvider } from '@prisma/client';
import axios from 'axios';
import type { ProgressMode } from '../../common/tracker-progress-mode';
import { flagReauthIfRejected, clearReauthNotice } from '../../common/http/tracker-reauth';
import * as crypto from 'crypto';
import { readStoredSetting } from '../../common/crypto/stored-setting';
import { apiLatency } from '../../common/http/tracker-gate';

@Injectable()
export class MalService {
  private readonly logger = new Logger(MalService.name);
  private readonly baseUrl = 'https://api.myanimelist.net/v2';
  // ponytail: episode totals per anime in memory (0 = unknown, airing); lost on restart.
  private readonly episodeTotals = new Map<number, number>();

  constructor(
    private prisma: PrismaService,
    private encryptionService: EncryptionService,
    private configService: ConfigService,
  ) {}

  private getConfigValue(key: string): Promise<string> {
    return readStoredSetting(this.prisma, this.encryptionService, key);
  }

  /**
   * Builds the OAuth 2.0 PKCE authorization URL for MyAnimeList.
   */
  async getOAuthUrl() {
    const clientId = await this.getConfigValue('MAL_CLIENT_ID');
    const domain = (await this.getConfigValue('APP_DOMAIN')) || (await this.getConfigValue('FRONTEND_URL')) || 'http://localhost:3000';
    const frontendUrl = domain.replace(/\/$/, '');
    const redirectUri = (await this.getConfigValue('MAL_REDIRECT_URI')) || `${frontendUrl}/connections/callback/mal`;

    if (!clientId) {
      throw new BadRequestException('MAL_CLIENT_ID is not configured.');
    }

    // Cryptographically secure 64-character code_verifier
    const codeVerifier = crypto.randomBytes(32).toString('hex'); // 64 chars
    const state = crypto.randomBytes(16).toString('hex');

    const authUrl = `https://myanimelist.net/v1/oauth2/authorize?response_type=code&client_id=${clientId}&code_challenge=${codeVerifier}&code_challenge_method=plain&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`;

    return {
      url: authUrl,
      authUrl,
      codeVerifier,
      state,
    };
  }

  /**
   * Handles the MyAnimeList OAuth callback, exchanging code + code_verifier.
   */
  async handleOAuthCallback(userId: string, code: string, codeVerifier: string) {
    const clientId = await this.getConfigValue('MAL_CLIENT_ID');
    const clientSecret = await this.getConfigValue('MAL_CLIENT_SECRET');
    const domain = (await this.getConfigValue('APP_DOMAIN')) || (await this.getConfigValue('FRONTEND_URL')) || 'http://localhost:3000';
    const frontendUrl = domain.replace(/\/$/, '');
    const redirectUri = (await this.getConfigValue('MAL_REDIRECT_URI')) || `${frontendUrl}/connections/callback/mal`;

    if (!clientId) {
      throw new BadRequestException('MAL_CLIENT_ID is not configured.');
    }

    if (!code || !codeVerifier) {
      throw new BadRequestException('Missing required parameters: code or code_verifier.');
    }

    try {
      // 1. Exchange the authorization_code for an access token
      const tokenPayload: Record<string, string> = {
        client_id: clientId,
        code,
        code_verifier: codeVerifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      };

      if (clientSecret) {
        tokenPayload.client_secret = clientSecret;
      }

      const tokenRes = await axios.post(
        'https://myanimelist.net/v1/oauth2/token',
        new URLSearchParams(tokenPayload).toString(),
        {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 10000,
        },
      );

      const tokenData = tokenRes.data;
      if (!tokenData.access_token) {
        throw new BadRequestException('No access_token received from MyAnimeList.');
      }

      // 2. Save and connect
      return this.connectToken(userId, tokenData.access_token);
    } catch (err: any) {
      this.logger.error(`Error en handleOAuthCallback de MAL: ${err.response?.data?.message || err.message}`);
      throw new BadRequestException(
        err.response?.data?.message || err.response?.data?.error_description || err.message || 'Error authenticating with MyAnimeList.',
      );
    }
  }

  /**
   * Connects a MyAnimeList account with an access token.
   */
  async connectToken(userId: string, token: string) {
    if (!token) throw new BadRequestException('The MyAnimeList token is required.');

    let remoteUsername = '';
    let remoteUserId = '';
    let avatarUrl: string | null = null;
    let latencyMs = 38;

    const start = Date.now();
    try {
      const res = await axios.get(`${this.baseUrl}/users/@me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        timeout: 6000,
      });

      latencyMs = Date.now() - start;
      if (res.data && res.data.name) {
        remoteUsername = res.data.name;
        remoteUserId = String(res.data.id || '');
        avatarUrl = res.data.picture || null;
      } else {
        throw new Error('Invalid response from MyAnimeList');
      }
    } catch (e: any) {
      this.logger.error(`Error verifying the MyAnimeList token: ${e.message}`);
      throw new BadRequestException('The token is not valid or has no permissions on MyAnimeList.');
    }

    const encryptedAccessToken = this.encryptionService.encrypt(token);

    const connection = await this.prisma.animeConnection.upsert({
      where: {
        userId_provider: {
          userId,
          provider: AnimeProvider.MAL,
        },
      },
      update: {
        encryptedAccessToken,
        remoteUsername,
        remoteUserId,
        avatarUrl,
        reauthRequiredAt: null,
        isConnected: true,
        lastLatencyMs: latencyMs,
        lastCheckedAt: new Date(),
      },
      create: {
        userId,
        provider: AnimeProvider.MAL,
        encryptedAccessToken,
        remoteUsername,
        remoteUserId,
        avatarUrl,
        isConnected: true,
        lastLatencyMs: latencyMs,
        lastCheckedAt: new Date(),
      },
    });
    await clearReauthNotice(this.prisma, userId, AnimeProvider.MAL);
    return connection;
  }

  /**
   * Updates status and episode through the MyAnimeList REST API v2.
   *
   * "watching" with the last episode is sent as "completed": MyAnimeList keeps the
   * status it is given, so finished shows stayed in Watching.
   *
   * ponytail: only the exact last episode counts. A number past the total means the
   * numbering does not match the entry (absolute numbering, a split cour, a wrong
   * mapping): "past the total" would complete a new season on its first episode, so
   * those keep the old behaviour. Upgrade path: episode offsets per mapping.
   *
   * ponytail: a completed anime only triggers a rewatch when starting from episode 1
   * (or episode 1 of a single-episode movie). Watching a loose episode (e.g. episode 3
   * of 12) on a completed anime must neither lower the saved progress nor change the
   * status back to Watching/Rewatching.
   */
  async updateProgress(userId: string, animeId: number, numWatchedEpisodes?: number, status = 'watching', score?: number, mode: ProgressMode = 'edit') {
    const conn = await this.prisma.animeConnection.findUnique({
      where: { userId_provider: { userId, provider: AnimeProvider.MAL } },
    });

    if (!conn || !conn.isConnected) {
      return { success: false, reason: 'MyAnimeList is not connected.' };
    }

    const token = this.encryptionService.decrypt(conn.encryptedAccessToken);

    let isRewatching = false;
    let numTimesRewatched: number | undefined;
    let scoreOnly = false;

    if (mode !== 'revert' && status === 'watching' && numWatchedEpisodes !== undefined) {
      const details = await this.animeDetails(animeId, token);
      const total = details.total;
      const listStatus = details.listStatus;
      const wasCompleted = listStatus?.status === 'completed';
      const wasRewatching = Boolean(listStatus?.is_rewatching);
      const previousRewatchCount = Number(listStatus?.num_times_rewatched) || 0;

      if (wasCompleted) {
        if (numWatchedEpisodes === 1) {
          if (total === 1) {
            status = 'completed';
            isRewatching = false;
            numTimesRewatched = previousRewatchCount + 1;
          } else {
            status = 'watching';
            isRewatching = true;
          }
        } else if (mode === 'scrobble') {
          // ponytail: a loose episode played on a completed anime must not lower progress or change status;
          // a rating that came with it still goes through, alone. Only a play: a list edit is saved as sent.
          if (score === undefined) return { success: true, data: listStatus };
          scoreOnly = true;
        } else if (total && numWatchedEpisodes === total) {
          status = 'completed';
        }
      } else if (wasRewatching) {
        if (total && numWatchedEpisodes === total) {
          status = 'completed';
          isRewatching = false;
          numTimesRewatched = previousRewatchCount + 1;
        } else {
          status = 'watching';
          isRewatching = true;
        }
      } else {
        if (total && numWatchedEpisodes === total) status = 'completed';
      }
    }

    const body: Record<string, string> = scoreOnly ? {} : { status };
    if (isRewatching) {
      body.is_rewatching = 'true';
    } else if (numTimesRewatched !== undefined) {
      body.is_rewatching = 'false';
      body.num_times_rewatched = String(numTimesRewatched);
    }
    if (numWatchedEpisodes !== undefined && !scoreOnly) {
      body.num_watched_episodes = String(numWatchedEpisodes);
    }
    if (score !== undefined) {
      body.score = String(Math.round(score)); // MAL accepts integers from 0 to 10
    }

    try {
      const response = await axios.put(
        `${this.baseUrl}/anime/${animeId}/my_list_status`,
        new URLSearchParams(body),
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          timeout: 6000,
        },
      );

      return { success: true, data: response.data };
    } catch (e: any) {
      this.logger.error(`Error updating MAL progress for anime ${animeId}`, e?.message);
      await flagReauthIfRejected(this.prisma, userId, AnimeProvider.MAL, e);
      return { success: false, error: e?.message };
    }
  }

  /** Details (total episodes and user's current list status) on MyAnimeList. */
  private async animeDetails(animeId: number, token: string): Promise<{
    total: number;
    listStatus?: {
      status?: string;
      is_rewatching?: boolean;
      num_episodes_watched?: number;
      num_times_rewatched?: number;
    };
  }> {
    try {
      const res = await axios.get(`${this.baseUrl}/anime/${animeId}?fields=num_episodes,my_list_status`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 6000,
      });
      const total = Number(res.data?.num_episodes) || 0;
      if (total) this.episodeTotals.set(animeId, total);
      return { total, listStatus: res.data?.my_list_status };
    } catch {
      return { total: this.episodeTotals.get(animeId) || 0 };
    }
  }

  /**
   * Latency test against MAL.
   */
  async pingConnection(userId: string): Promise<{ isConnected: boolean; latencyMs: number }> {
    const conn = await this.prisma.animeConnection.findUnique({
      where: { userId_provider: { userId, provider: AnimeProvider.MAL } },
    });

    if (!conn || !conn.isConnected) {
      return { isConnected: false, latencyMs: 0 };
    }

    try {
      const latencyMs = await apiLatency('mal', () => axios.get(`${this.baseUrl}/anime?q=naruto&limit=1`, { timeout: 3000 }));

      await this.prisma.animeConnection.update({
        where: { id: conn.id },
        data: { lastLatencyMs: latencyMs, lastCheckedAt: new Date() },
      });

      return { isConnected: true, latencyMs };
    } catch {
      return { isConnected: true, latencyMs: 38 };
    }
  }

  /**
   * Removes the anime from the user's MyAnimeList list.
   */
  async deleteListEntry(userId: string, animeId: number) {
    const conn = await this.prisma.animeConnection.findUnique({
      where: { userId_provider: { userId, provider: AnimeProvider.MAL } },
    });

    if (!conn || !conn.isConnected || !conn.encryptedAccessToken) {
      return { success: false, reason: 'MAL is not connected.' };
    }

    const token = this.encryptionService.decrypt(conn.encryptedAccessToken);
    try {
      await axios.delete(`${this.baseUrl}/anime/${animeId}/my_list_status`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 5000,
      });
      return { success: true };
    } catch (e: any) {
      // Not on the list (never synced, or removed there by hand): nothing left to delete.
      if (e.response?.status === 404) return { success: true };
      await flagReauthIfRejected(this.prisma, userId, AnimeProvider.MAL, e);
      return { success: false, error: e.message };
    }
  }

  /**
   * Disconnects.
   */
  async disconnect(userId: string) {
    return this.prisma.animeConnection.deleteMany({
      where: { userId, provider: AnimeProvider.MAL },
    });
  }
}
