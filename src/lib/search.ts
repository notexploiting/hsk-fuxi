/**
 * Dictionary search by characters, pinyin (with or without tones) or English.
 */
import type { Dictionary } from './dict';
import { hasHan } from './segment';
import { hasToneInfo, markedKey, plainKey } from './pinyin';

export interface SearchResult {
  word: string;
  py: string;
  gloss: string;
  level: number | null;
  score: number;
  match: 'hanzi' | 'pinyin' | 'english';
}

export function search(dict: Dictionary, raw: string, limit = 60): SearchResult[] {
  const query = raw.trim();
  if (!query) return [];

  const results = new Map<string, SearchResult>();

  if (hasHan(query)) {
    collectHanziMatches();
  } else {
    collectPinyinMatches();
    collectEnglishMatches();
  }
  return [...results.values()].sort((a, b) => b.score - a.score).slice(0, limit);

  // Each match contributes a base score. Add ranking adjustments and keep the
  // highest-scoring match per word across entries, readings, and search types.
  function addMatch(word: string, baseScore: number, match: SearchResult['match']) {
    const entry = dict.hsk(word);
    const level = entry?.level ?? null;
    const levelBonus = level ? 40 - level * 3 : 0;
    const frequencyBonus = entry?.freq ? Math.max(0, 10 - entry.freq / 600) : 0;
    const bonus = levelBonus + frequencyBonus - word.length * 0.5;
    const score = baseScore + bonus;
    const previous = results.get(word);
    if (previous && previous.score >= score) return;
    results.set(word, { word, py: dict.pinyin(word), gloss: dict.gloss(word, 4), level, score, match });
  }

  function collectHanziMatches() {
    const simp = dict.toSimplified(query);
    if (dict.has(query) || dict.has(simp)) addMatch(simp, 100, 'hanzi');
    for (const h of dict.allHsk()) {
      if (h.simp === simp) continue;
      if (h.simp.startsWith(simp)) addMatch(h.simp, 60, 'hanzi');
      else if (h.simp.includes(simp)) addMatch(h.simp, 45, 'hanzi');
    }
    let extra = 0;
    dict.forEachCedict((w) => {
      if (extra > 400 || w === simp || results.has(w)) return;
      if (w.startsWith(simp)) {
        addMatch(w, 30, 'hanzi');
        extra++;
      } else if (w.length <= simp.length + 3 && w.includes(simp)) {
        addMatch(w, 15, 'hanzi');
        extra++;
      }
    });
  }

  function collectPinyinMatches() {
    const looksPinyin = /^[a-zA-Züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ:\s1-5']+$/u.test(query.normalize('NFC'));
    if (!looksPinyin) return;

    const useTones = hasToneInfo(query);
    const toKey = useTones ? markedKey : plainKey;
    const key = toKey(query);
    if (!key) return;

    for (const entry of dict.allHsk()) {
      for (const reading of entry.readings) {
        const readingKey = toKey(reading.num);
        if (readingKey === key) addMatch(entry.simp, 90, 'pinyin');
        else if (readingKey.startsWith(key) && key.length >= 2) addMatch(entry.simp, 50, 'pinyin');
      }
    }
    if (!dict.cedictLoaded) return;

    const index = dict.pinyinIndex();
    const keys = useTones ? index.marked : index.plain;
    let matches = 0;
    // Exact matches use the CC-CEDICT match limit first.
    for (let i = 0; i < keys.length && matches < 300; i++) {
      if (keys[i] === key) {
        const entry = dict.entryAt(i);
        addMatch(entry.simp, entry.proper ? 40 : 70, 'pinyin');
        matches++;
      }
    }
    if (key.length < 3) return;
    for (let i = 0; i < keys.length && matches < 300; i++) {
      if (keys[i].length > key.length && keys[i].startsWith(key)) {
        const entry = dict.entryAt(i);
        if (!entry.proper) addMatch(entry.simp, 20, 'pinyin');
        matches++;
      }
    }
  }

  function collectEnglishMatches() {
    const lower = query.toLowerCase();
    if (!/[a-z]/i.test(lower) || lower.length < 2) return;

    const wordRe = new RegExp(`(^|[^a-z])${escapeRe(lower)}($|[^a-z])`);
    const scoreDefs = (defs: string[]): number => {
      let best = 0;
      for (const d0 of defs) {
        const d = d0.toLowerCase().replace(/\([^)]*\)/g, '').trim();
        const bare = d.replace(/^to /, '');
        if (d === lower || bare === lower) best = Math.max(best, 85);
        else if (wordRe.test(d)) best = Math.max(best, d.split(/\s+/).length <= 3 ? 55 : 35);
      }
      return best;
    };
    for (const h of dict.allHsk()) {
      const s = scoreDefs(h.readings.flatMap((r) => r.defs));
      if (s) addMatch(h.simp, s, 'english');
    }
    if (dict.cedictLoaded) {
      let n = 0;
      dict.forEachCedict((w, i) => {
        if (n > 500) return;
        const line = dict.cedictLine(i);
        if (!line.toLowerCase().includes(lower)) return;
        const e = dict.entryAt(i);
        if (e.proper) return;
        const s = scoreDefs(e.defs);
        if (s) {
          addMatch(w, s - 10, 'english');
          n++;
        }
      });
    }
  }
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
