import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { featuredReciters } from './featured-reciters.js';

const recitations = z.object({
  reciters: z.array(z.object({
    id: z.number().int(),
    name: z.string(),
    moshaf: z.array(z.object({
      id: z.number().int(),
      name: z.string(),
      server: z.string(),
      surah_list: z.string(),
    })),
  })),
});
const surahs = z.object({
  suwar: z.array(z.object({ id: z.number().int().min(1).max(114), name: z.string() })),
});

function audioBase(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.hostname.endsWith('.mp3quran.net') &&
        !url.username && !url.password && !url.port && !url.search && !url.hash) {
      if (!url.pathname.endsWith('/')) url.pathname += '/';
      return url.href;
    }
  } catch {}
  return null;
}

async function readCatalog() {
  const [readers, chapters] = await Promise.all(['reciters', 'suwar'].map(async (path) => {
    const response = await fetch('https://www.mp3quran.net/api/v3/' + path + '?language=ar', {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Quran catalog unavailable');
    return response.json() as Promise<unknown>;
  }));
  const reciters = recitations.parse(readers).reciters.flatMap(({ id, name, moshaf }) => {
    const editions = moshaf.flatMap((edition) => {
      const base = audioBase(edition.server);
      const surahIds = edition.surah_list.split(',').map(Number)
        .filter((id) => Number.isInteger(id) && id >= 1 && id <= 114);
      return base && surahIds.length ? [{ id: edition.id, name: edition.name, base, surahIds }] : [];
    });
    return editions.length ? [{ id, name, editions }] : [];
  });
  return { reciters: [...reciters, ...featuredReciters], surahs: surahs.parse(chapters).suwar };
}

@Injectable()
export class QuranCatalog {
  private cached?: { value: Awaited<ReturnType<typeof readCatalog>>; expiresAt: number };
  private pending?: ReturnType<typeof readCatalog>;

  async get() {
    if (this.cached && this.cached.expiresAt > Date.now()) return this.cached.value;
    this.pending ??= readCatalog().then((value) => {
      this.cached = { value, expiresAt: Date.now() + 3600000 };
      return value;
    }).finally(() => { this.pending = undefined; });
    try {
      return await this.pending;
    } catch {
      if (this.cached) return this.cached.value;
      throw new ServiceUnavailableException('تعذّر تحميل القرّاء والسور. جرّب تاني بعد شوية.');
    }
  }

  async list() {
    const catalog = await this.get();
    return {
      surahs: catalog.surahs,
      reciters: catalog.reciters.map((reader) => ({
        ...reader,
        editions: reader.editions.map(({ id, name, surahIds }) => ({ id, name, surahIds })),
      })),
    };
  }

  async resolve(reciterId: number, editionId: number, surahId: number) {
    const catalog = await this.get();
    const reader = catalog.reciters.find(({ id }) => id === reciterId);
    const edition = reader?.editions.find(({ id }) => id === editionId);
    const surah = catalog.surahs.find(({ id }) => id === surahId);
    if (!reader || !edition?.surahIds.includes(surahId) || !surah) {
      throw new BadRequestException('السورة دي مش متاحة للرواية المختارة.');
    }
    return {
      reciter: reader.name,
      surah: surah.name,
      audioUrl: new URL(String(surahId).padStart(3, '0') + '.mp3', edition.base).href,
    };
  }
}
