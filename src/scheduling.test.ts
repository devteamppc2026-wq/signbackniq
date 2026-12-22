import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pool } from 'mysql2/promise';
import { DisplayService } from './modules/display/display.service.js';
import { NewsService } from './modules/news/news.service.js';
import type { NewsRepository } from './modules/news/news.repository.js';
import { createNewsInput, newsInput } from './modules/news/news.dto.js';
import { ScreensService } from './modules/screens/screens.service.js';
import type { ScreensRepository } from './modules/screens/screens.repository.js';
import { MysqlTickerRepository } from './modules/ticker/mysql-ticker.repository.js';
import { TickerService } from './modules/ticker/ticker.service.js';
import type { Settings, TickerRepository } from './modules/ticker/ticker.repository.js';
import { scheduleInput } from './modules/video-schedules/video-schedules.dto.js';
import { VideoSchedulesService } from './modules/video-schedules/video-schedules.service.js';
import type { VideoSchedulesRepository } from './modules/video-schedules/video-schedules.repository.js';

const now = new Date('2026-11-23T09:00:00.000Z');
const clip = {
  title: 'فيديو النقابة',
  videoUrl: '/uploads/cloud/00000000-0000-4000-8000-000000000000.mp4',
  startsAt: '2026-11-23T11:00:00+02:00',
  endsAt: '2026-11-23T09:15:00Z',
};

test('news can publish immediately or use its own duration and publication window', () => {
  const input = { title: 'خبر النقابة', body: 'وصف الخبر' };
  const defaults = newsInput.parse(input);
  assert.equal(defaults.screenKey, undefined);
  assert.equal(newsInput.parse({ ...input, screenKey: null }).screenKey, null);
  assert.equal(newsInput.parse({ ...input, screenKey: 'reception' }).screenKey, 'reception');
  assert.equal(newsInput.safeParse({ ...input, screenKey: 'unknown' }).success, false);
  assert.equal(defaults.status, 'published');
  assert.equal(defaults.slideSeconds, null);
  assert.equal(defaults.startsAt, null);
  assert.equal(
    newsInput
      .parse({ ...input, slideSeconds: 25, startsAt: clip.startsAt })
      .startsAt?.toISOString(),
    now.toISOString(),
  );
  assert.equal(newsInput.safeParse({ ...input, slideSeconds: 0 }).success, false);
  assert.equal(
    newsInput.safeParse({ ...input, startsAt: clip.endsAt, endsAt: clip.startsAt }).success,
    false,
  );
});

test('new text and video items share five-second slides and a one-week publication window', () => {
  const justBefore = Date.now();
  const input = { title: 'خبر من غير وصف', videoUrl: clip.videoUrl };
  const parsed = createNewsInput.parse(input);
  assert.equal(parsed.body, '');
  assert.equal(parsed.slideSeconds, 5);
  assert.equal(parsed.videoUrl, clip.videoUrl);
  assert.ok(parsed.startsAt!.valueOf() >= justBefore);
  assert.equal(parsed.endsAt!.valueOf() - parsed.startsAt!.valueOf(), 7 * 86400_000);
  assert.equal(createNewsInput.parse({ ...input, priority: 18, endsAt: null }).priority, 18);
  assert.equal(createNewsInput.safeParse({ ...input, priority: 3.5 }).success, false);
});

test('video stories can use their full duration outside the range for text and photo stories', () => {
  for (const duration of [2, 180, 65_535]) {
    const story = { title: 'فيديو النقابة', slideSeconds: duration };
    assert.equal(newsInput.parse({ ...story, videoUrl: clip.videoUrl }).slideSeconds, duration);
    assert.equal(newsInput.safeParse(story).success, false);
  }
  assert.equal(
    newsInput.safeParse({ title: 'فيديو النقابة', videoUrl: clip.videoUrl, slideSeconds: 65_536 })
      .success,
    false,
  );
});

test('full-screen news requires a video and a scheduled end', () => {
  assert.equal(newsInput.parse({ ...clip, videoFullscreen: true }).videoFullscreen, true);
  assert.equal(newsInput.parse(clip).videoFullscreen, undefined);
  assert.equal(newsInput.safeParse({ ...clip, videoUrl: null, videoFullscreen: true }).success, false);
  assert.equal(newsInput.safeParse({ ...clip, endsAt: null, videoFullscreen: true }).success, false);
  assert.equal(newsInput.safeParse({ ...clip, videoFullscreen: 'true' }).success, false);
});

test('video sound can be enabled or disabled only for a video', () => {
  assert.equal(newsInput.parse({ ...clip, videoSoundEnabled: true }).videoSoundEnabled, true);
  assert.equal(newsInput.parse({ ...clip, videoSoundEnabled: false }).videoSoundEnabled, false);
  assert.equal(newsInput.parse(clip).videoSoundEnabled, undefined);
  assert.equal(newsInput.safeParse({ ...clip, videoUrl: null, videoSoundEnabled: true }).success, false);
  assert.equal(newsInput.safeParse({ ...clip, videoSoundEnabled: 'true' }).success, false);
});

test('video can wait for a screen, target all screens or require a specific screen ID', () => {
  assert.equal(scheduleInput.parse({ ...clip, target: 'unassigned' }).screenId, null);
  assert.equal(scheduleInput.parse({ ...clip, target: 'all' }).screenId, null);
  assert.equal(scheduleInput.parse({ ...clip, target: 'screen', screenId: 2 }).screenId, 2);
  assert.equal(scheduleInput.safeParse({ ...clip, target: 'screen' }).success, false);
  assert.equal(scheduleInput.safeParse({ ...clip, target: 'all', screenId: 2 }).success, false);
  assert.equal(
    scheduleInput.safeParse({ ...clip, target: 'all', endsAt: clip.startsAt }).success,
    false,
  );
});

test('display evaluates stories, ticker and the screen video at the same instant', async () => {
  let selectedScreen = 0;
  const requestedNewsScreens: string[] = [];
  const news = new NewsService({
    listNews: async (at: Date, screen: string) => {
      assert.equal(at, now);
      requestedNewsScreens.push(screen);
      return [];
    },
    headlines: async (ids: number[], at: Date) => {
      assert.equal(at, now);
      assert.deepEqual(ids, [5, 2, 3]);
      return new Map([
        [2, 'خبر الاستقبال'],
        [3, 'الثالث'],
        [5, 'الخامس'],
      ]);
    },
  } as unknown as NewsRepository);
  const screens = new ScreensService({
    screen: async (key: string) =>
      key === 'main' ? { id: 1, key, name: 'الرئيسية' } : { id: 2, key, name: 'قاعة' },
  } as ScreensRepository);
  const ticker = new TickerService(
    {
      settings: async (screen: string) => ({
        ticker: 'النص الاحتياطي',
        slideSeconds: screen === 'reception' ? 18 : 12,
        tickerNewsIds: [5, 2, 3],
      }),
    } as TickerRepository,
    news,
  );
  const videos = new VideoSchedulesService({
    activeSchedule: async (id: number, at: Date) => {
      selectedScreen = id;
      assert.equal(at, now);
      return null;
    },
  } as VideoSchedulesRepository);
  const service = new DisplayService(news, screens, ticker, videos);
  assert.equal((await service.feed('main', now)).settings.ticker, 'النص الاحتياطي • الخامس • خبر الاستقبال • الثالث');
  assert.equal(selectedScreen, 1);
  assert.deepEqual((await service.feed('reception', now)).settings, { ticker: 'النص الاحتياطي • الخامس • خبر الاستقبال • الثالث', slideSeconds: 18 });
  assert.equal(selectedScreen, 2);
  assert.equal((await service.feed('hall', now)).settings.ticker, '');
  assert.equal(selectedScreen, 2);
  assert.deepEqual(requestedNewsScreens, ['main', 'reception', 'hall']);
});

test('immediate ticker selections persist and play outside article times alongside schedule-based selections', async () => {
  let headlineSelection = '[1,2]';
  const repository = new MysqlTickerRepository({
    execute: async (sql: string, params: string[]) => {
      if (sql.startsWith('SELECT')) return [[{ ticker: 'Fallback', slideSeconds: 5, headlineSelection }]];
      headlineSelection = params[1]!;
      return [];
    },
  } as unknown as Pool);
  const news = new NewsService({
    headlines: async (ids: number[], at?: Date) => {
      if (at) assert.equal(at, now);
      const eligible: [number, string][] = at ? [[2, 'Current']] : [[1, 'Earlier'], [2, 'Current']];
      return new Map(eligible.filter(([id]) => ids.includes(id)));
    },
  } as NewsRepository);
  const ticker = new TickerService(repository, news);
  const selection = { text: 'Fallback', newsIds: [1, 2] };

  assert.deepEqual(await ticker.ticker(), selection);
  assert.equal((await ticker.forScreen('main', now)).ticker, 'Fallback • Current');

  await ticker.saveTicker({ ...selection, showNow: true });
  assert.deepEqual(JSON.parse(headlineSelection), { ids: [1, 2], showNow: true });
  assert.deepEqual(await ticker.ticker(), { ...selection, showNow: true });
  assert.equal((await ticker.forScreen('main', now)).ticker, 'Fallback • Earlier • Current');

  await ticker.saveTicker(selection);
  assert.deepEqual(JSON.parse(headlineSelection), [1, 2]);
  assert.equal((await ticker.forScreen('main', now)).ticker, 'Fallback • Current');

  await ticker.updateHeadlines({ add: [1], remove: [], showNow: true }, 'main');
  assert.deepEqual(JSON.parse(headlineSelection), { ids: [1, 2], immediateIds: [1] });
  assert.deepEqual(await ticker.ticker(), { ...selection, immediateIds: [1] });
  assert.equal((await ticker.forScreen('main', now)).ticker, 'Fallback • Earlier • Current');
});

test('archived links on Main do not block text updates across different screen tickers', async () => {
  const main = { ticker: 'Main text', slideSeconds: 5, tickerNewsIds: [50, 64] };
  const reception = { ticker: 'Reception text', slideSeconds: 8, tickerNewsIds: [3, 2], tickerShowNow: true };
  const settings = new Map<string, Settings>([['main', main], ['reception', reception]]);
  const ticker = new TickerService({
    settings: async (screen = 'main') => settings.get(screen)!,
    saveTicker: async ({ text, newsIds, showNow }, screen = 'main') => {
      settings.set(screen, { ...settings.get(screen)!, ticker: text, tickerNewsIds: newsIds, tickerShowNow: showNow });
    },
  } as TickerRepository, new NewsService({
    headlines: async ids => new Map(ids.filter(id => id === 2 || id === 3).map(id => [id, String(id)])),
  } as NewsRepository));

  assert.deepEqual(await ticker.ticker('main'), { text: 'Main text', newsIds: null });
  assert.deepEqual(await ticker.ticker('reception'), { text: 'Reception text', newsIds: [3, 2], showNow: true });
  await assert.rejects(ticker.saveTicker({ text: 'Retry', newsIds: [50, 99] }, 'both'), { status: 400 });
  assert.deepEqual(settings.get('main'), main);
  assert.deepEqual(settings.get('reception'), reception);

  await ticker.saveTicker({ text: 'New main text', newsIds: main.tickerNewsIds }, 'main');
  await ticker.saveTicker({ text: 'New reception text', newsIds: reception.tickerNewsIds, showNow: true }, 'reception');
  assert.equal(settings.get('main')?.tickerNewsIds, null);
  assert.equal((await ticker.forScreen('main', now)).ticker, 'New main text');
  assert.deepEqual(settings.get('reception'), { ...reception, ticker: 'New reception text' });
});
