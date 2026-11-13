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
  const q = raw.trim();
  if (!q) return [];
  const results = new Map<string, SearchResult>();
  const add = (word: string, score: number, match: SearchResult['match']) => {
    const level = dict.level(word);
    const h = dict.hsk(word);
    // HSK words first, then common ones (frequency rank), then shorter words
    const bonus = (level ? 40 - level * 3 : 0) + (h?.freq ? Math.max(0, 10 - h.freq / 600) : 0) - word.length * 0.5;
    const total = score + bonus;
    const prev = results.get(word);
    if (prev && prev.score >= total) return;
    results.set(word, { word, py: dict.pinyin(word), gloss: dict.gloss(word, 4), level, score: total, match });
  };

  if (hasHan(q)) {
    const simp = dict.toSimplified(q);
    if (dict.has(q) || dict.has(simp)) add(simp, 100, 'hanzi');
    for (const h of dict.allHsk()) {
      if (h.simp === simp) continue;
      if (h.simp.startsWith(simp)) add(h.simp, 60, 'hanzi');
      else if (h.simp.includes(simp)) add(h.simp, 45, 'hanzi');
    }
    let extra = 0;
    dict.forEachCedict((w) => {
      if (extra > 400 || w === simp || results.has(w)) return;
      if (w.startsWith(simp)) {
        add(w, 30, 'hanzi');
        extra++;
      } else if (w.length <= simp.length + 3 && w.includes(simp)) {
        add(w, 15, 'hanzi');
        extra++;
      }
    });
    return top(results, limit);
  }

  const lower = q.toLowerCase();
  const looksPinyin = /^[a-zA-Züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ:\s1-5']+$/u.test(q.normalize('NFC'));

  // ---- pinyin ----
  if (looksPinyin) {
    const toned = hasToneInfo(q);
    const key = toned ? markedKey(q) : plainKey(q);
    if (key) {
      for (const h of dict.allHsk()) {
        for (const r of h.readings) {
          const k = toned ? markedKey(r.num) : plainKey(r.num);
          if (k === key) add(h.simp, 90, 'pinyin');
          else if (k.startsWith(key) && key.length >= 2) add(h.simp, 50, 'pinyin');
        }
      }
      if (dict.cedictLoaded) {
        const idx = dict.pinyinIndex();
        const keys = toned ? idx.marked : idx.plain;
        let n = 0;
        for (let i = 0; i < keys.length && n < 300; i++) {
          if (keys[i] === key) {
            const e = dict.entryAt(i);
            add(e.simp, e.proper ? 40 : 70, 'pinyin');
            n++;
          }
        }
        if (key.length >= 3) {
          for (let i = 0; i < keys.length && n < 300; i++) {
            if (keys[i].length > key.length && keys[i].startsWith(key)) {
              const e = dict.entryAt(i);
              if (!e.proper) add(e.simp, 20, 'pinyin');
              n++;
            }
          }
        }
      }
    }
  }

  // ---- English ----
  if (/[a-z]/i.test(lower) && lower.length >= 2) {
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
      if (s) add(h.simp, s, 'english');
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
          add(w, s - 10, 'english');
          n++;
        }
      });
    }
  }
  return top(results, limit);
}

function top(results: Map<string, SearchResult>, limit: number) {
  return [...results.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
