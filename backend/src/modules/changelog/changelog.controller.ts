import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CHANGELOG } from './changelog';
import { ChangelogService } from './changelog.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('api/changelog')
export class ChangelogController {
  constructor(private changelog: ChangelogService) {}

  /** Public: the same list the /changelog page shows. */
  @Get()
  list() {
    return CHANGELOG;
  }

  @Get('votes')
  @UseGuards(JwtAuthGuard)
  votes(@CurrentUser() user: any) {
    return this.changelog.votes(user.id);
  }

  @Post('votes')
  @UseGuards(JwtAuthGuard)
  vote(@CurrentUser() user: any, @Body() body: { key?: unknown; value?: unknown }) {
    return this.changelog.vote(user.id, body?.key, body?.value);
  }
}
