import { parseReading, type Reading } from '../lib/reading';

const files = import.meta.glob('./library/*.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** Built-in readings, in file order. Together they use every HSK 1–3 word (see tests/library.test.ts). */
export const LIBRARY: Reading[] = Object.entries(files)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, text]) => parseReading(text, `lib-${path.replace(/^.*\/(\d+-)?|\.txt$/g, '')}`));

export const LIBRARY_BY_ID = new Map(LIBRARY.map((r) => [r.id, r]));
