import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { NewsService } from '../news/news.service.js';
import { MAIN_SCREEN } from '../screens/screens.dto.js';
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

  async headlines(screen = MAIN_SCREEN) {
    return (await this.news.list(undefined, screen))
      .filter((item) => item.category === 'union' && item.status === 'published' && !item.archivedAt)
      .map(({ id, title, startsAt, endsAt }) => ({ id, title, startsAt, endsAt }));
  }

  async ticker(screen = MAIN_SCREEN) {
    const { ticker, tickerNewsIds } = await this.repository.settings(screen);
    return { text: ticker, newsIds: tickerNewsIds };
  }

  async saveTicker(input: TickerInput, screen = MAIN_SCREEN) {
    if (input.newsIds && (await this.news.headlines(input.newsIds, undefined, screen)).size !== input.newsIds.length) {
      throw new BadRequestException('اختار أخبار منشورة من قسم النقابة.');
    }
    await this.repository.saveTicker(input, screen);
  }

  async forScreen(key: string, at: Date) {
    if (key !== MAIN_SCREEN && key !== 'reception') {
      return { ticker: '', slideSeconds: (await this.repository.settings()).slideSeconds };
    }
    const { ticker, slideSeconds, tickerNewsIds } = await this.repository.settings(key);
    if (!tickerNewsIds?.length) return { ticker, slideSeconds };
    const headlines = await this.news.headlines(tickerNewsIds, at, key);
    const selected = tickerNewsIds
      .map((id) => headlines.get(id))
      .filter(Boolean)
      .join(' • ');
    return { ticker: selected || ticker, slideSeconds };
  }
}
