import { useCallback } from 'react';
import { S, type StringKey } from './strings';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { segment, textLevel, hasHan } from '../lib/segment';
import type { Dictionary } from '../lib/dict';

type Params = Record<string, string | number>;

const levelCache = new WeakMap<Dictionary, Map<string, number>>();
const pinyinCache = new WeakMap<Dictionary, Map<string, string>>();

function fillPlaceholders(template: string, params?: Params) {
  return params ? template.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? '')) : template;
}

// CC-CEDICT changes segmentation and readings on the same Dictionary object.
function labelCacheKey(dict: Dictionary, text: string): string {
  return `${dict.cedictLoaded ? 1 : 0}|${text}`;
}

function chineseTemplateLevel(dict: Dictionary, template: string): number {
  let levels = levelCache.get(dict);
  if (!levels) levelCache.set(dict, (levels = new Map()));
  const key = labelCacheKey(dict, template);
  let level = levels.get(key);
  if (level === undefined) {
    level = textLevel(template.replace(/\{\w+\}/g, ''), dict);
    levels.set(key, level);
  }
  return level;
}

export function pinyinOfText(dict: Dictionary, zh: string): string {
  let readings = pinyinCache.get(dict);
  if (!readings) pinyinCache.set(dict, (readings = new Map()));
  const key = labelCacheKey(dict, zh);
  let pinyin = readings.get(key);
  if (pinyin === undefined) {
    pinyin = segment(zh, dict)
      .filter((token) => token.kind === 'word')
      .map((token) => dict.pinyin(token.text))
      .join(' ');
    readings.set(key, pinyin);
  }
  return pinyin;
}

export interface Translated {
  /** text to show */
  text: string;
  /** whether `text` is the Chinese version */
  isZh: boolean;
  zh: string;
  en: string;
  /** tooltip: pinyin · English (or the Chinese, when English is shown) */
  title: string;
}

export function useT() {
  const { dict, version } = useDict();
  const level = useSettings((s) => s.level);
  return useCallback(
    (key: StringKey, params?: Params): Translated => {
      const template = S[key];
      // Base the language on the label template so inserted values cannot change it.
      const isZh = hasHan(template.zh) && chineseTemplateLevel(dict, template.zh) <= level;
      const zh = fillPlaceholders(template.zh, params);
      const en = fillPlaceholders(template.en, params);
      const title = isZh ? `${pinyinOfText(dict, zh)} · ${en}` : hasHan(zh) ? zh : en;
      return { text: isZh ? zh : en, isZh, zh, en, title };
    },
    // Refresh memoized consumers when the full dictionary updates label difficulty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dict, version, level],
  );
}

/** Just the display string. */
export function useTs() {
  const t = useT();
  return useCallback((key: StringKey, params?: Params) => t(key, params).text, [t]);
}

interface TProps {
  k: StringKey;
  params?: Params;
  /** Place an optional English hint under or beside the Chinese, or use the tooltip alone. */
  hint?: 'sub' | 'inline' | 'none';
  className?: string;
}

/** Interface text in Chinese when it's within your level, English otherwise. */
export function T({ k, params, hint = 'none', className }: TProps) {
  const t = useT();
  const uiHints = useSettings((s) => s.uiHints);
  const tr = t(k, params);
  const showHint = tr.isZh && uiHints && hint !== 'none' && tr.en !== tr.zh;
  if (hint === 'sub' && showHint) {
    return (
      <span className={`inline-flex flex-col leading-tight ${className ?? ''}`} title={tr.title}>
        <span className="zh">{tr.text}</span>
        <span className="text-[0.68em] opacity-60 tracking-normal">{tr.en}</span>
      </span>
    );
  }
  return (
    <span className={`${tr.isZh ? 'zh' : ''} ${className ?? ''}`} title={tr.title}>
      {tr.text}
      {showHint && hint === 'inline' && <span className="ml-1.5 text-[0.8em] opacity-60">{tr.en}</span>}
    </span>
  );
}
