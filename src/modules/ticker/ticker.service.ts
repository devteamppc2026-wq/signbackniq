import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { NewsService } from '../news/news.service.js';
import { MAIN_SCREEN, targetScreens, type PublishingScreen, type PublishingTarget } from '../screens/screens.dto.js';
import { maxTickerHeadlines, maxTickerTextLength, type SettingsInput, type TickerConfiguration, type TickerCustomInput, type TickerHeadlinesInput, type TickerInput } from './ticker.dto.js';
import { TICKER_REPOSITORY, type Settings, type TickerRepository } from './ticker.repository.js';

function timing(newsIds: number[], immediate: ReadonlySet<number>) {
  const immediateIds = newsIds.filter(id => immediate.has(id));
  if (!immediateIds.length) return {};
  return immediateIds.length === newsIds.length ? { showNow: true } : { immediateIds };
}

function immediateHeadlines(config: TickerConfiguration) {
  return new Set(config.showNow ? config.newsIds ?? [] : config.immediateIds ?? []);
}

function storedTicker(settings: Settings): TickerConfiguration {
  return {
    text: settings.ticker,
    newsIds: settings.tickerNewsIds?.length ? settings.tickerNewsIds : null,
    showNow: settings.tickerShowNow,
    immediateIds: settings.tickerImmediateIds,
  };
}

function withHeadlines(config: TickerConfiguration, newsIds: number[]): TickerConfiguration {
  return { text: config.text, newsIds: newsIds.length ? newsIds : null, ...timing(newsIds, immediateHeadlines(config)) };
}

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
    return this.availableTicker(await this.repository.settings(screen));
  }

  private async availableTicker(settings: Settings) {
    const config = storedTicker(settings);
    const ids = config.newsIds ?? [];
    if (!ids.length) return withHeadlines(config, []);
    const available = await this.news.headlines(ids);
    return withHeadlines(config, ids.filter(id => available.has(id)));
  }

  private async lockScreens(target: PublishingTarget) {
    const rows: { screen: PublishingScreen; settings: Settings }[] = [];
    for (const screen of targetScreens(target)) {
      rows.push({ screen, settings: await this.repository.settings(screen, true) });
    }
    return rows;
  }

  async saveTicker(input: TickerInput, target: PublishingTarget = MAIN_SCREEN) {
    const rows = await this.lockScreens(target);
    const { expected, ...configuration } = input;
    if (expected) {
      const snapshot = JSON.stringify(withHeadlines(expected, expected.newsIds ?? []));
      for (const { settings } of rows) {
        const current = await this.availableTicker(settings);
        if (snapshot !== JSON.stringify({ ...current, text: current.text.trim() })) {
          throw new ConflictException('الشريط اتغير بعد ما فتحته. حدّث القائمة وحاول تاني.');
        }
      }
    }
    const { newsIds } = configuration;
    let update = configuration;
    if (newsIds) {
      const available = await this.news.headlines(newsIds);
      if (available.size !== newsIds.length) {
        const previouslyLinked = new Set(rows.flatMap(({ settings }) => settings.tickerNewsIds ?? []));
        if (newsIds.some(id => !available.has(id) && !previouslyLinked.has(id))) {
          throw new BadRequestException('في عناوين ما بقتش متاحة للشاشات. افتح اختيار الأخبار وحدّث العناوين.');
        }
        update = withHeadlines(configuration, newsIds.filter(id => available.has(id)));
      }
    }
    for (const { screen } of rows) await this.repository.saveTicker(update, screen);
  }

  async addCustom(input: TickerCustomInput, target: PublishingTarget) {
    const rows = await this.lockScreens(target);
    const updates = rows.flatMap(({ screen, settings }) => {
      const config = storedTicker(settings);
      const items = config.text.split(/(?: •)?(?:\r\n?|\n)/u).map(line => line.trim()).filter(Boolean);
      if (items.includes(input.text)) return [];
      items.splice(input.priority - 1, 0, input.text);
      const text = items.join(' •\n');
      if (text.length > maxTickerTextLength) {
        throw new BadRequestException('إجمالي النص المضاف للشريط لازم يكون ١٥٠٠ حرف أو أقل.');
      }
      return [{ screen, config: { ...config, text } }];
    });
    for (const { screen, config } of updates) await this.repository.saveTicker(config, screen);
  }

  async updateHeadlines(input: TickerHeadlinesInput, target: PublishingTarget) {
    const rows = await this.lockScreens(target);
    const relevant = [...new Set([...input.add, ...rows.flatMap(({ settings }) => settings.tickerNewsIds ?? [])])];
    const available = await this.news.headlines(relevant);
    if (input.add.some(id => !available.has(id))) {
      throw new BadRequestException('في عناوين ما بقتش متاحة للشاشات. افتح اختيار الأخبار وحدّث العناوين.');
    }
    const removed = new Set(input.remove);
    const selections = rows.map(({ screen, settings }) => {
      const config = storedTicker(settings);
      const ids = config.newsIds ?? [];
      const newsIds = [...new Set([...ids.filter(id => available.has(id) && !removed.has(id)), ...input.add])];
      if (newsIds.length > maxTickerHeadlines) {
        throw new BadRequestException('أقصى عدد للعناوين على كل شاشة هو ١٠٠.');
      }
      const immediate = immediateHeadlines(config);
      for (const id of input.add) {
        if (input.showNow) immediate.add(id);
        else immediate.delete(id);
      }
      return { screen, config: { text: config.text, newsIds: newsIds.length ? newsIds : null, ...timing(newsIds, immediate) } };
    });
    for (const { screen, config } of selections) await this.repository.saveTicker(config, screen);
  }

  async forScreen(key: string, at: Date) {
    if (key !== MAIN_SCREEN && key !== 'reception') {
      return { ticker: '', slideSeconds: (await this.repository.settings()).slideSeconds };
    }
    const settings = await this.repository.settings(key);
    const config = storedTicker(settings);
    const ids = config.newsIds ?? [];
    if (!ids.length) return { ticker: config.text, slideSeconds: settings.slideSeconds };
    const immediate = immediateHeadlines(config);
    const nowIds = ids.filter(id => immediate.has(id));
    const scheduledIds = ids.filter(id => !immediate.has(id));
    const [now, scheduled] = await Promise.all([
      nowIds.length ? this.news.headlines(nowIds) : null,
      scheduledIds.length ? this.news.headlines(scheduledIds, at) : null,
    ]);
    const selected = ids.map(id => now?.get(id) ?? scheduled?.get(id));
    return { ticker: [config.text, ...selected].filter(Boolean).join(' • '), slideSeconds: settings.slideSeconds };
  }
}
