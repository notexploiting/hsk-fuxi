import type { Dictionary } from './dict';
import type { Reading } from './reading';
import { segment, wordInfo } from './segment';
import { wordStatus, type WordStatus } from './knowledge';

export interface ReadingStats {
  totalWords: number;
  knownWords: number;
  knownPct: number;
  /** unique words you don't know yet, in order of appearance */
  unknown: { word: string; status: WordStatus; level: number | null }[];
  /** HSK words this reading exposes you to (unique) */
  hskWords: string[];
}

export function readingLines(r: Pick<Reading, 'title' | 'lines'>): string[] {
  return [r.title, ...r.lines.filter((l) => l.kind !== 'break').map((l) => l.zh)];
}

export function analyzeTexts(dict: Dictionary, texts: string[], isKnown: (w: string) => boolean, level: number): ReadingStats {
  let total = 0;
  let known = 0;
  const unknown = new Map<string, { word: string; status: WordStatus; level: number | null }>();
  const hsk = new Set<string>();
  for (const text of texts) {
    for (const t of segment(text, dict)) {
      if (t.kind !== 'word') continue;
      total++;
      const simp = dict.toSimplified(t.text);
      const info = wordInfo(dict, simp);
      for (const w of info.subwords) hsk.add(w);
      const status = wordStatus(dict, simp, isKnown, level);
      if (status === 'known') known++;
      else if (!unknown.has(simp)) unknown.set(simp, { word: simp, status, level: info.effectiveLevel ?? info.level });
    }
  }
  return {
    totalWords: total,
    knownWords: known,
    knownPct: total ? Math.round((100 * known) / total) : 100,
    unknown: [...unknown.values()],
    hskWords: [...hsk],
  };
}

export function analyzeReading(dict: Dictionary, r: Pick<Reading, 'title' | 'lines'>, isKnown: (w: string) => boolean, level: number) {
  return analyzeTexts(dict, readingLines(r), isKnown, level);
}
