import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDict } from './helpers';
import { S } from '../src/i18n/strings';
import { T } from '../src/i18n/T';
import { textLevel, hasHan } from '../src/lib/segment';

const settings = vi.hoisted(() => ({ level: 1, uiHints: true }));
vi.mock('../src/state/settings', () => ({
  useSettings: (select: (state: typeof settings) => unknown) => select(settings),
}));
vi.mock('../src/state/dict', () => ({ useDict: () => ({ dict: loadDict(), version: 1 }) }));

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
  it('switches a label to Chinese at its HSK level and displays the optional hint', () => {
    const renderLabel = () => renderToStaticMarkup(createElement(T, { k: 'navWords', hint: 'inline' }));
    settings.level = 2;
    settings.uiHints = true;
    expect(renderLabel()).toContain('title="词典">Dictionary</span>');

    settings.level = 3;
    expect(renderLabel()).toContain('>词典<span');
    expect(renderLabel()).toContain('>Dictionary</span>');

    settings.uiHints = false;
    expect(renderLabel()).toContain('>词典</span>');
    expect(renderLabel()).not.toContain('>Dictionary</span>');
  });
  it('chooses a language from the template before inserting values', () => {
    settings.level = 3;
    const html = renderToStaticMarkup(createElement(T, { k: 'score', params: { n: '龘', total: 10 } }));
    expect(html).toContain('>龘 / 10 对了</span>');
  });
});
