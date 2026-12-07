import { Controller, Get, Post, Delete, Body, Param, Query, Res, UseGuards, NotFoundException, UploadedFile, UseInterceptors, BadRequestException, StreamableFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { HistoryService } from './history.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('api/history')
@UseGuards(JwtAuthGuard)
export class HistoryController {
  constructor(private historyService: HistoryService) {}

  @Get()
  async getHistory(
    @CurrentUser() user: any,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
  ) {
    return this.historyService.getUserHistory(user.id, page, limit, search);
  }

  @Get('stats/summary')
  async getSummary(@CurrentUser() user: any) {
    return this.historyService.getStatsSummary(user.id);
  }

  @Get('stats/heatmap')
  async getHeatmap(@CurrentUser() user: any) {
    return this.historyService.getViewingHeatmap(user.id);
  }

  @Get('stats/wrapped')
  async getYearSummary(@CurrentUser() user: any, @Query('year') year?: string) {
    return this.historyService.getYearSummary(user.id, year);
  }

  @Get('card')
  async getStatsCard(@CurrentUser() user: any) {
    return this.historyService.getStatsCard(user.id);
  }

  @Post('card')
  async setStatsCard(@CurrentUser() user: any, @Body() body: { enabled?: unknown }) {
    return this.historyService.setStatsCard(user.id, body?.enabled === true);
  }

  @Post('card/background')
  async setStatsCardBackground(@CurrentUser() user: any, @Body() body: { background?: unknown }) {
    return this.historyService.setStatsCardBackground(user.id, body?.background);
  }

  @Post('card/image/position')
  async setStatsCardImagePosition(@CurrentUser() user: any, @Body() body: { position?: unknown }) {
    return this.historyService.setStatsCardImagePosition(user.id, body?.position);
  }

  @Get('card/image')
  async getStatsCardImage(@CurrentUser() user: any, @Res() res: Response) {
    const image = await this.historyService.getStatsCardImage(user.id);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(image);
  }

  @Post('card/image')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async uploadStatsCardImage(@CurrentUser() user: any, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Attach a valid image file.');
    return this.historyService.uploadStatsCardImage(user.id, file.buffer);
  }

  @Delete(':id')
  async deleteAndRevert(
    @CurrentUser() user: any,
    @Param('id') id: string,
  ) {
    return this.historyService.deleteAndRevert(user.id, id);
  }
}

/** The public stats card, embeddable anywhere: /api/card/<id>.svg or .png (add ?lang=es for Spanish). No session. */
@Controller('api/card')
export class StatsCardController {
  constructor(private historyService: HistoryService) {}

  /** Who a public profile page (/u/<username>) shows: only users whose card is on. */
  @Get('user/:username')
  async cardOwner(@Param('username') username: string) {
    const owner = await this.historyService.findStatsCardOwner(username);
    if (!owner) throw new NotFoundException();
    return owner;
  }

  @Get(':file')
  async card(@Param('file') file: string, @Query('lang') lang: string | undefined, @Res({ passthrough: true }) res: Response) {
    const match = /^([A-Za-z0-9_-]{16})\.(svg|png)$/.exec(file);
    if (!match) throw new NotFoundException();
    const [, id, ext] = match;
    const language = lang === 'es' ? 'es' : 'en';
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (ext === 'png') {
      res.setHeader('Content-Type', 'image/png');
      return new StreamableFile(await this.historyService.renderStatsCardPng(id, language));
    }
    const svg = await this.historyService.renderStatsCard(id, language);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    // Opened on its own, the image may run nothing.
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:");
    return svg;
  }
}
