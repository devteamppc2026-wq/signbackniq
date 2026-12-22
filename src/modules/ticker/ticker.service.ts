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
    if (!tickerNewsIds?.length) return { text: ticker, newsIds: null };
    const available = await this.news.headlines(tickerNewsIds);
    const newsIds = tickerNewsIds.filter(id => available.has(id));
    return {
      text: ticker,
      newsIds: newsIds.length ? newsIds : null,
      ...(newsIds.length > 0 && tickerShowNow && { showNow: true }),
    };
  }

  async saveTicker(input: TickerInput, target: PublishingTarget = MAIN_SCREEN) {
    const screens = targetScreens(target);
    const { newsIds } = input;
    if (newsIds) {
      const available = await this.news.headlines(newsIds);
      if (available.size !== newsIds.length) {
        const settings = await Promise.all(screens.map(screen => this.repository.settings(screen)));
        const previouslyLinked = new Set(settings.flatMap(screen => screen.tickerNewsIds ?? []));
        if (newsIds.some(id => !available.has(id) && !previouslyLinked.has(id))) {
          throw new BadRequestException('في عناوين ما بقتش متاحة للشاشات. افتح اختيار الأخبار وحدّث العناوين.');
        }
        const retained = newsIds.filter(id => available.has(id));
        input = { ...input, newsIds: retained.length ? retained : null };
      }
    }
    for (const screen of screens) await this.repository.saveTicker(input, screen);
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
