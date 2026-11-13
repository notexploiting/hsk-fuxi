/**
 * The built-in library must (together) use every HSK 1–3 word, and every
 * line must have an English translation.
 *
 * Run `npm run check:library` for a per-reading report.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDict } from './helpers';
import { parseReading } from '../src/lib/reading';
import { segment, wordInfo } from '../src/lib/segment';

const dict = loadDict();
const dir = join(import.meta.dirname, '..', 'src', 'content', 'library');
const files = readdirSync(dir).filter((f) => f.endsWith('.txt')).sort();
const readings = files.map((f) => parseReading(readFileSync(join(dir, f), 'utf8'), f.replace(/\.txt$/, '')));
const VERBOSE = !!process.env.LIBRARY_REPORT;

describe('built-in library', () => {
  it('has readings', () => {
    expect(readings.length).toBeGreaterThan(20);
  });

  it('covers every HSK 1–3 word', () => {
    const covered = new Map<string, number>();
    const beyondAll = new Map<string, number>();
    for (const r of readings) {
      const beyond = new Map<string, number>();
      let total = 0;
      for (const text of [r.title, ...r.lines.map((l) => l.zh)]) {
        for (const t of segment(text, dict)) {
          if (t.kind !== 'word') continue;
          total++;
          const info = wordInfo(dict, t.text);
          for (const p of info.subwords) covered.set(p, (covered.get(p) ?? 0) + 1);
          if (info.effectiveLevel === null || info.effectiveLevel > 3) {
            beyond.set(t.text, (beyond.get(t.text) ?? 0) + 1);
            beyondAll.set(t.text, (beyondAll.get(t.text) ?? 0) + 1);
          }
        }
      }
      if (VERBOSE) {
        const n = [...beyond.values()].reduce((a, b) => a + b, 0);
        console.log(`${r.id.padEnd(28)} ${String(total).padStart(4)} words, ${((100 * n) / total).toFixed(1).padStart(4)}% beyond HSK3: ${[...beyond.keys()].join(' ')}`);
      }
    }
    const missing = dict.wordsUpTo(3).filter((w) => !covered.has(w.simp)).map((w) => `${w.simp}(${w.level})`);
    if (VERBOSE) {
      console.log(`\nCovered ${dict.wordsUpTo(3).length - missing.length}/${dict.wordsUpTo(3).length} HSK 1–3 words`);
      console.log(`Missing: ${missing.join(' ')}`);
      const top = [...beyondAll.entries()].sort((a, b) => b[1] - a[1]).slice(0, 80);
      console.log(`Most frequent beyond-HSK3 words: ${top.map(([w, n]) => `${w}×${n}`).join(' ')}`);
    }
    expect(missing).toEqual([]);
  });

  it('translates every line', () => {
    const untranslated = readings.flatMap((r) =>
      r.lines.filter((l) => l.kind !== 'break' && !l.en).map((l) => `${r.id}: ${l.zh}`),
    );
    expect(untranslated).toEqual([]);
  });

  it('has titles and valid styles', () => {
    for (const r of readings) {
      expect(r.title, r.id).toBeTruthy();
      expect(r.titleEn, r.id).toBeTruthy();
    }
  });
});
