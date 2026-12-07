import { Controller, Get, Post, Delete, Body, Param, UseGuards, Query, ForbiddenException } from '@nestjs/common';
import { MappingsService, parseMappingsQuery } from './mappings.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('api/mappings')
@UseGuards(JwtAuthGuard)
export class MappingsController {
  constructor(private mappingsService: MappingsService) {}

  /** With ?page= one page at a time (the mappings page); without it, the whole list (export). */
  @Get()
  async getMappings(
    @CurrentUser() user: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    if (page) return this.mappingsService.pageMappings({ userId: user.id }, parseMappingsQuery({ page, limit, search, status }));
    return this.mappingsService.getUserMappings(user.id);
  }

  @Get('admin/all')
  async getAllAdminMappings(
    @CurrentUser() user: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    const isAdmin = user.role === 'ADMIN';
    return this.mappingsService.getAdminMappingsPage(isAdmin, parseMappingsQuery({ page, limit, search, status }));
  }

  @Post(':id/toggle-global')
  async toggleGlobalMapping(@CurrentUser() user: any, @Param('id') id: string) {
    const isAdmin = user.role === 'ADMIN';
    if (!isAdmin && user.settings && !user.settings.canEditMappings) {
      throw new ForbiddenException('You do not have permission to change the scope of mappings.');
    }
    return this.mappingsService.toggleGlobal(user.id, id, isAdmin);
  }

  @Post('approve-pending')
  async approveAllPending(@CurrentUser() user: any) {
    if (user.settings && !user.settings.canEditMappings && user.role !== 'ADMIN') {
      throw new ForbiddenException('You do not have permission to approve mappings.');
    }
    return this.mappingsService.approveAllPending(user.id);
  }

  @Post(':id/approve')
  async approveMapping(@CurrentUser() user: any, @Param('id') id: string) {
    const isAdmin = user.role === 'ADMIN';
    if (user.settings && !user.settings.canEditMappings && !isAdmin) {
      throw new ForbiddenException('You do not have permission to approve mappings.');
    }
    return this.mappingsService.approveMapping(user.id, id, isAdmin);
  }

  @Post('manual')
  async setManualMapping(
    @CurrentUser() user: any,
    @Body()
    data: {
      mappingId?: string;
      plexTitle: string;
      plexSeason?: number;
      episodeStart?: number | null;
      episodeEnd?: number | null;
      anilistMediaId?: number | null;
      anilistTitle: string;
      malMediaId?: number;
      malTitle?: string;
      kitsuMediaId?: number;
      kitsuTitle?: string;
      isGlobal?: boolean;
    },
  ) {
    const isAdmin = user.role === 'ADMIN';
    if (user.settings && !user.settings.canEditMappings && !isAdmin) {
      throw new ForbiddenException('You do not have permission to create or edit mappings.');
    }
    return this.mappingsService.setManualMapping(user.id, data, isAdmin);
  }

  @Delete(':id')
  async unlinkMapping(@CurrentUser() user: any, @Param('id') id: string) {
    const isAdmin = user.role === 'ADMIN';
    if (user.settings && !user.settings.canEditMappings && !isAdmin) {
      throw new ForbiddenException('You do not have permission to unlink or delete mappings.');
    }
    return this.mappingsService.unlinkMapping(user.id, id, isAdmin);
  }

  /** Read-only: which anime a scrobble of this title/season/episode would sync to, and why. */
  @Get('resolve')
  async resolve(
    @CurrentUser() user: any,
    @Query('title') title?: string,
    @Query('season') season?: string,
    @Query('episode') episode?: string,
  ) {
    return this.mappingsService.resolvePreview(user.id, title, season, episode);
  }

  @Get('search-remote')
  async searchRemote(@Query('q') query: string, @Query('season') season?: string) {
    const seasonNumber = season ? parseInt(season, 10) : 1;
    return this.mappingsService.searchRemoteTitles(query, isNaN(seasonNumber) ? 1 : seasonNumber);
  }

  @Post('import')
  async importMappings(@CurrentUser() user: any, @Body() body: { items: any[] }) {
    if (user.settings && !user.settings.canEditMappings && user.role !== 'ADMIN') {
      throw new ForbiddenException('You do not have permission to import mappings.');
    }
    const isAdmin = user.role === 'ADMIN';
    return this.mappingsService.importMappings(user.id, body.items, isAdmin);
  }
}
