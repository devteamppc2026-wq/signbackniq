import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { NewsService } from '../news/news.service.js';
import { MAIN_SCREEN, targetScreens, type PublishingTarget } from '../screens/screens.dto.js';
import type { SettingsInput, TickerInput } from './ticker.dto.js';
import { TICKER_REPOSITORY, type TickerRepository } from './ticker.repository.js';

@Injectable()
export class TickerService {
  constructor(
    @Inject(TICKER_REPOSITORY) private readonly repository: TickerRepository,
    private readonly news: NewsService,
  ) {}

  async settings(screen = MAIN_SCREEN) {
    const { ticker, slideSeconds } = await this.repository.settings(screen);
    return { ticker, slideSeconds };
  }

  saveSettings(input: SettingsInput, screen = MAIN_SCREEN) {
    return this.repository.saveSettings(input, screen);
  }

  headlines() {
    return this.news.listHeadlines();
  }

  async ticker(screen = MAIN_SCREEN) {
    const { ticker, tickerNewsIds, tickerShowNow } = await this.repository.settings(screen);
    return { text: ticker, newsIds: tickerNewsIds, ...(tickerShowNow && { showNow: true }) };
  }

  async saveTicker(input: TickerInput, target: PublishingTarget = MAIN_SCREEN) {
    if (input.newsIds && (await this.news.headlines(input.newsIds)).size !== input.newsIds.length) {
      throw new BadRequestException('اختار أخبار منشورة على الشاشات.');
    }
    for (const screen of targetScreens(target)) await this.repository.saveTicker(input, screen);
  }

  async forScreen(key: string, at: Date) {
    if (key !== MAIN_SCREEN && key !== 'reception') {
      return { ticker: '', slideSeconds: (await this.repository.settings()).slideSeconds };
    }
    const { ticker, slideSeconds, tickerNewsIds, tickerShowNow } = await this.repository.settings(key);
    if (!tickerNewsIds?.length) return { ticker, slideSeconds };
    const headlines = await this.news.headlines(tickerNewsIds, tickerShowNow ? undefined : at);
    const selected = tickerNewsIds
      .map((id) => headlines.get(id))
      .filter(Boolean)
      .join(' • ');
    return { ticker: selected || ticker, slideSeconds };
  }
}
