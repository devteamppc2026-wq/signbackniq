import { Body, Controller, Get, HttpCode, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { TrackAudit } from '../audit/audit.interceptor.js';
import { TICKER_PERMISSION } from '../auth/identity.js';
import { PermissionsGuard, RequireAnyPermission } from '../auth/permissions.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { CairoInformationService } from '../feeds/civic.js';
import { settingsInput, tickerCustomInput, tickerHeadlinesInput, tickerInput, type SettingsInput, type TickerCustomInput, type TickerHeadlinesInput, type TickerInput } from './ticker.dto.js';
import { TickerService } from './ticker.service.js';
import { publishingScreen, publishingTarget, targetScreens, type PublishingScreen, type PublishingTarget } from '../screens/screens.dto.js';

const targetScreen = new ZodValidationPipe(publishingScreen.default('main'));
const writeTarget = new ZodValidationPipe(publishingTarget.default('main'));

@Controller('api/admin')
@UseGuards(SessionGuard)
export class TickerController {
  constructor(
    private readonly display: TickerService,
    private readonly civic: CairoInformationService,
  ) {}

  @Get('settings')
  @UseGuards(AdminGuard)
  async settings(@Query('screen', targetScreen) screen: PublishingScreen) {
    return { ...(await this.display.settings(screen)), ...(await this.civic.get()) };
  }

  @Put('settings')
  @TrackAudit('settings.update')
  @UseGuards(AdminGuard)
  @HttpCode(204)
  async writeSettings(@Body(new ZodValidationPipe(settingsInput)) input: SettingsInput, @Query('screen', writeTarget) target: PublishingTarget) {
    for (const screen of targetScreens(target)) await this.display.saveSettings(input, screen);
  }

  @Get('ticker/headlines')
  @UseGuards(PermissionsGuard)
  @RequireAnyPermission([TICKER_PERMISSION])
  headlines() {
    return this.display.headlines();
  }

  @Get('ticker')
  @UseGuards(PermissionsGuard)
  @RequireAnyPermission([TICKER_PERMISSION])
  ticker(@Query('screen', targetScreen) screen: PublishingScreen) {
    return this.display.ticker(screen);
  }

  @Put('ticker')
  @TrackAudit('ticker.update')
  @UseGuards(PermissionsGuard)
  @RequireAnyPermission([TICKER_PERMISSION])
  @HttpCode(204)
  async writeTicker(@Body(new ZodValidationPipe(tickerInput)) input: TickerInput, @Query('screen', writeTarget) target: PublishingTarget) {
    await this.display.saveTicker(input, target);
  }

  @Post('ticker/custom')
  @TrackAudit('ticker.update')
  @UseGuards(PermissionsGuard)
  @RequireAnyPermission([TICKER_PERMISSION])
  @HttpCode(204)
  async addCustom(@Body(new ZodValidationPipe(tickerCustomInput)) input: TickerCustomInput, @Query('screen', writeTarget) target: PublishingTarget) {
    await this.display.addCustom(input, target);
  }

  @Post('ticker/headlines')
  @TrackAudit('ticker.update')
  @UseGuards(PermissionsGuard)
  @RequireAnyPermission([TICKER_PERMISSION])
  @HttpCode(204)
  async updateHeadlines(@Body(new ZodValidationPipe(tickerHeadlinesInput)) input: TickerHeadlinesInput, @Query('screen', writeTarget) target: PublishingTarget) {
    await this.display.updateHeadlines(input, target);
  }
}
