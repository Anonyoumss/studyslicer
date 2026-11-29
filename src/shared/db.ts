import Dexie, { type Table } from 'dexie';
import type {
  Category,
  DreamImageRow,
  LearningEntry,
  SearchRecord,
  StudySlice,
  VerdictCacheEntry,
} from './types';

export class StudyDB extends Dexie {
  slices!: Table<StudySlice, number>;
  searches!: Table<SearchRecord, number>;
  verdictCache!: Table<VerdictCacheEntry, string>;
  learnings!: Table<LearningEntry, number>;
  dreamImages!: Table<DreamImageRow, number>;

  constructor() {
    super('studyslicer');
    this.version(1).stores({
      slices: '++id, timestamp, domain, category, verdict, [timestamp+domain]',
      searches: '++id, timestamp, engine, query, tabId',
      verdictCache: 'key, expiresAt, createdAt',
      learnings: '++id, keyword, category, source, weight, createdAt',
    });
    this.version(2).stores({
      dreamImages: '++id, university, createdAt',
    });
  }
}

export const db = new StudyDB();

// ── helpers ─────────────────────────────────────────────────────────────────

export function hashKey(url: string, title: string): string {
  const input = `${url}|${title}`;
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

export async function getCachedVerdict(
  url: string,
  title: string,
): Promise<VerdictCacheEntry | undefined> {
  const key = hashKey(url, title);
  const entry = await db.verdictCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    await db.verdictCache.delete(key);
    return undefined;
  }
  return entry;
}

export async function putCachedVerdict(
  url: string,
  title: string,
  v: Omit<VerdictCacheEntry, 'key' | 'url' | 'createdAt' | 'expiresAt'>,
): Promise<void> {
  const now = Date.now();
  await db.verdictCache.put({
    key: hashKey(url, title),
    url,
    createdAt: now,
    expiresAt: now + 24 * 60 * 60 * 1000, // 24h
    ...v,
  });
}

export async function getLearnedKeywords(): Promise<
  { keyword: string; category: Category; weight: number }[]
> {
  const rows = await db.learnings.orderBy('weight').reverse().limit(500).toArray();
  return rows.map((r) => ({
    keyword: r.keyword.toLowerCase(),
    category: r.category,
    weight: r.weight,
  }));
}

export async function learnKeywords(
  keywords: string[],
  category: Category,
  source: LearningEntry['source'],
): Promise<void> {
  for (const raw of keywords) {
    const keyword = raw.trim().toLowerCase();
    if (keyword.length < 3 || keyword.length > 60) continue;
    const existing = await db.learnings
      .where('keyword')
      .equals(keyword)
      .first();
    if (existing) {
      await db.learnings.update(existing.id!, {
        weight: existing.weight + 1,
        category,
      });
    } else {
      await db.learnings.add({
        keyword,
        category,
        source,
        weight: 1,
        createdAt: Date.now(),
      });
    }
  }
}

export function startOfDay(ts = Date.now()): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
