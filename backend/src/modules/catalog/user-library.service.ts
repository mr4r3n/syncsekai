import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/** User statistics and favorites. */
@Injectable()
export class UserLibraryService {
  constructor(
    private prisma: PrismaService,
  ) {}

  /**
   * Toggles an anime as favorite.
   */
  async toggleFavorite(
    userId: string,
    data: {
      animeId: string;
      title: string;
      coverUrl?: string;
      genres?: string[];
    },
  ) {
    const existing = await this.prisma.userFavorite.findUnique({
      where: {
        userId_animeId: {
          userId,
          animeId: String(data.animeId),
        },
      },
    });

    if (existing) {
      await this.prisma.userFavorite.delete({
        where: { id: existing.id },
      });
      return { isFavorite: false, message: 'Removed from favorites.' };
    } else {
      await this.prisma.userFavorite.create({
        data: {
          userId,
          animeId: String(data.animeId),
          title: data.title,
          coverUrl: data.coverUrl || null,
          genres: data.genres || [],
        },
      });
      return { isFavorite: true, message: 'Added to favorites.' };
    }
  }

  /**
   * Returns the user's favorite anime.
   */
  async getFavorites(userId: string) {
    return this.prisma.userFavorite.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
