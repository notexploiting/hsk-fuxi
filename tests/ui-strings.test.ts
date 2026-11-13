import { describe, expect, it } from 'vitest';
import { loadDict } from './helpers';
import { S } from '../src/i18n/strings';
import { textLevel, hasHan } from '../src/lib/segment';

const dict = loadDict();
const strip = (zh: string) => zh.replace(/\{\w+\}/g, '');

describe('interface strings', () => {
  it('uses only HSK 1–3 words in Chinese labels (unless marked beyond)', () => {
    const bad: string[] = [];
    for (const [key, v] of Object.entries(S)) {
      if (v.beyond || !hasHan(v.zh)) continue;
      const level = textLevel(strip(v.zh), dict);
      if (level > 3) bad.push(`${key}: ${v.zh} (level ${level})`);
    }
    expect(bad).toEqual([]);
  });
  it('marks beyond only when needed', () => {
    const unneeded = Object.entries(S)
      .filter(([, v]) => v.beyond && hasHan(v.zh) && textLevel(strip(v.zh), dict) <= 3)
      .map(([k, v]) => `${k}: ${v.zh}`);
    expect(unneeded).toEqual([]);
  });
});
