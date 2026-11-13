import { useCallback } from 'react';
import { S, type StringKey } from './strings';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { segment, textLevel, hasHan } from '../lib/segment';
import type { Dictionary } from '../lib/dict';

type Params = Record<string, string | number>;

const levelCache = new WeakMap<Dictionary, Map<string, number>>();
const pinyinCache = new WeakMap<Dictionary, Map<string, string>>();

function fill(t: string, params?: Params) {
  return params ? t.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? '')) : t;
}

function zhLevel(dict: Dictionary, zh: string): number {
  let m = levelCache.get(dict);
  if (!m) levelCache.set(dict, (m = new Map()));
  // segmentation changes once the full dictionary arrives, so cache per state
  const key = `${dict.cedictLoaded ? 1 : 0}|${zh}`;
  let l = m.get(key);
  if (l === undefined) {
    l = hasHan(zh) ? textLevel(zh.replace(/\{\w+\}/g, ''), dict) : 0;
    m.set(key, l);
  }
  return l;
}

export function pinyinOfText(dict: Dictionary, zh: string): string {
  let m = pinyinCache.get(dict);
  if (!m) pinyinCache.set(dict, (m = new Map()));
  const key = `${dict.cedictLoaded ? 1 : 0}|${zh}`;
  let p = m.get(key);
  if (p === undefined) {
    p = segment(zh, dict)
      .filter((t) => t.kind === 'word')
      .map((t) => dict.pinyin(t.text))
      .join(' ');
    m.set(key, p);
  }
  return p;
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
      const str = S[key];
      const zh = fill(str.zh, params);
      const en = fill(str.en, params);
      const isZh = hasHan(str.zh) && zhLevel(dict, str.zh) <= level;
      const title = isZh ? `${pinyinOfText(dict, zh)} · ${en}` : hasHan(zh) ? zh : en;
      return { text: isZh ? zh : en, isZh, zh, en, title };
    },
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
  /** "sub": small English line under the Chinese (when hints are on); "none": tooltip only */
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
        <span className="text-[0.68em] font-normal opacity-60 tracking-normal">{tr.en}</span>
      </span>
    );
  }
  return (
    <span className={`${tr.isZh ? 'zh' : ''} ${className ?? ''}`} title={tr.title}>
      {tr.text}
      {showHint && hint === 'inline' && <span className="ml-1.5 text-[0.8em] font-normal opacity-60">{tr.en}</span>}
    </span>
  );
}
