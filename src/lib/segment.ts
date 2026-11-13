/**
 * Chinese word segmentation + per-word analysis.
 *
 * Segmentation is a shortest-path search over the dictionary (HSK words are
 * slightly preferred so text splits the way a learner's word lists do).
 * Words that aren't on the HSK lists but are made entirely of HSK words
 * (这个, 看不懂, 吃饭 …) are "composite": they count as the highest level of
 * their parts, so they aren't flagged as unknown vocabulary.
 */
import type { Dictionary } from './dict';

export type TokenKind = 'word' | 'punct' | 'space' | 'latin' | 'newline';

export interface Token {
  text: string;
  kind: TokenKind;
}

const HAN_RE = /[㐀-鿿豈-﫿〇]/;
export const isHan = (ch: string) => HAN_RE.test(ch);
export const hasHan = (s: string) => HAN_RE.test(s);

/**
 * Cost of a word in the segmentation search: −log(probability) from corpus
 * counts, so the most likely split wins (as in jieba). HSK words get a small
 * discount so text splits the way a learner's word lists do.
 */
function wordCost(dict: Dictionary, w: string): number {
  const logTotal = Math.log(dict.corpusTotal);
  const level = dict.level(w);
  // HSK words are common by definition, even when the corpus list lacks them (不客气)
  const count = dict.count(w) || (level ? 300 : 0);
  let cost = logTotal - Math.log(count + 0.5);
  if (!count) {
    // not in the corpus: rare dictionary word, or a character we know nothing about
    cost = logTotal + (w.length === 1 && !dict.has(w) ? 6 : 1);
  }
  if (level && w.length > 1) cost -= level <= 3 ? 0.6 : 0.3;
  if (w.length > 1 && dict.isProperOnly(w) && !level) cost += 1.5;
  return cost;
}

/** Dictionary compounds we never keep as one token (they read better split, or carry a misleading gloss). */
const NEVER_WORD = new Set(['你妈', '你爸', '我妈', '我爸', '他妈', '她妈', '他爸', '她爸']);

/** Segment a run of Han characters. */
function segmentHan(run: string, dict: Dictionary, mode: 'all' | 'hsk' | 'partial' = 'all'): string[] | null {
  const chars = [...run];
  const n = chars.length;
  const maxLen = Math.min(dict.maxWordLength, 8);
  const best = new Float64Array(n + 1).fill(Infinity);
  const next = new Int32Array(n + 1).fill(-1);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    let w = '';
    for (let L = 1; L <= maxLen && i + L <= n; L++) {
      w += chars[i + L - 1];
      let cost: number;
      if (mode === 'hsk') {
        if (!dict.isHsk(w)) continue;
        cost = 1;
      } else if (mode === 'partial') {
        if (dict.isHsk(w)) cost = 1;
        else if (L === 1) cost = 2;
        else continue;
      } else {
        if (L > 1 && (!dict.has(w) || NEVER_WORD.has(w))) continue;
        cost = wordCost(dict, w);
      }
      const total = cost + best[i + L];
      if (total < best[i]) {
        best[i] = total;
        next[i] = i + L;
      }
    }
  }
  if (!Number.isFinite(best[0])) return null;
  const out: string[] = [];
  for (let i = 0; i < n; i = next[i]) out.push(chars.slice(i, next[i]).join(''));
  return out;
}

/** Split text into tokens (words, punctuation, spaces, Latin runs, newlines). */
export function segment(text: string, dict: Dictionary): Token[] {
  const tokens: Token[] = [];
  const re = /(\n)|([㐀-鿿豈-﫿〇]+)|([A-Za-z0-9À-ɏ'’.\-]+)|([ \t　]+)|(.)/gsu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1]) tokens.push({ text: '\n', kind: 'newline' });
    else if (m[2]) {
      const words = segmentHan(m[2], dict)!;
      for (let i = 0; i < words.length; i++) {
        // clock times: 九点十分 is 九/点/十/分, not 十分 "very"
        if (words[i] === '十分' && words[i - 1] === '点') tokens.push({ text: '十', kind: 'word' }, { text: '分', kind: 'word' });
        else tokens.push({ text: words[i], kind: 'word' });
      }
    }
    else if (m[3]) tokens.push({ text: m[3], kind: 'latin' });
    else if (m[4]) tokens.push({ text: m[4], kind: 'space' });
    else tokens.push({ text: m[5], kind: 'punct' });
  }
  return tokens;
}

export interface WordInfo {
  /** HSK level of the word, or the highest level among its HSK parts; null = not made of HSK words */
  level: number | null;
  /**
   * Level a learner effectively needs: the HSK level for list words and for
   * "transparent" compounds (这个, 看不懂, 我们的, 天天 …); null for words
   * whose meaning isn't obvious from their parts (外卖, 小说 …) or that aren't
   * made of HSK words at all.
   */
  effectiveLevel: number | null;
  /** HSK words this word is made of ([word] itself for HSK words); null when not fully composable */
  parts: string[] | null;
  /** HSK words found inside the word even when it isn't fully composable (吃饭 → 吃) */
  subwords: string[];
  /** True when the word itself is an HSK list entry (or its 儿-form) */
  isHsk: boolean;
  /** Composite of HSK words whose meaning follows from its parts */
  transparent: boolean;
}

/** Characters whose presence makes a compound grammatical rather than a new word. */
const FUNCTION_CHARS = new Set(
  '不没了的得地个一二两三四五六七八九十百千万零这那哪们着过很太也都就还吗呢吧啊么些每几来去完给见到'.split(''),
);

/** Common two-character combinations that are just their parts. */
const TRANSPARENT = new Set(
  (
    '吃饭 喝水 喝茶 看书 读书 写字 回家 上课 下课 好看 好听 好玩 每天 今年 明年 男生 女生 男朋友 女朋友 ' +
    '开门 关门 开灯 关灯 洗手 洗脸 买菜 做饭 做菜 起来 出去 进去 回去 回来 进来 出来 上去 下去 ' +
    '看到 听到 找到 想到 说到 走路 坐车 开车 打车 很好 真好 太好 好的 是的 对的 对了 好了 ' +
    '大的 小的 新的 老家 大家 早饭 午饭 晚饭 中饭 晚安 生日快乐 哥哥姐姐 下班 下雪 头疼 开会 出门 上次 下次 ' +
    '有点 有点儿 早点 早点儿 晚点 晚点儿 上学 放学 下午好 早上好 晚上好 中午好 家人 家里 在家 想要 更多 ' +
    '白色 黑色 红色 蓝色 绿色 黄色 春天 夏天 秋天 冬天 网上 门口 楼上 楼下 里面 外面 上面 下面 今晚 明早 汉字 中文字'
  ).split(/\s+/),
);

const infoCache = new WeakMap<Dictionary, Map<string, WordInfo>>();
const cacheState = new WeakMap<Dictionary, boolean>();

function isReduplication(w: string, dict: Dictionary): boolean {
  const c = [...w];
  if (c.length === 2) return c[0] === c[1];
  if (c.length === 4) {
    if (c[0] === c[2] && c[1] === c[3]) return dict.isHsk(c[0] + c[1]); // 休息休息
    if (c[0] === c[1] && c[2] === c[3]) return dict.isHsk(c[0] + c[2]); // 高高兴兴
  }
  return false;
}

export function wordInfo(dict: Dictionary, word: string): WordInfo {
  // results depend on whether CC-CEDICT has loaded (traditional forms, segmentation)
  let cache = infoCache.get(dict);
  if (!cache || cacheState.get(dict) !== dict.cedictLoaded) {
    infoCache.set(dict, (cache = new Map()));
    cacheState.set(dict, dict.cedictLoaded);
  }
  const hit = cache.get(word);
  if (hit) return hit;
  let info: WordInfo;
  const simp = dict.toSimplified(word);
  // 玩儿 → 玩, 一点 → 一点儿, 一会 → 一会儿: treat erhua and non-erhua forms as the same word
  const h =
    dict.hsk(simp) ??
    (simp.length > 1 && simp.endsWith('儿') ? dict.hsk(simp.slice(0, -1)) : undefined) ??
    (simp.length > 1 ? dict.hsk(simp + '儿') : undefined);
  if (h) info = { level: h.level, effectiveLevel: h.level, parts: [h.simp], subwords: [h.simp], isHsk: true, transparent: true };
  else if (!hasHan(simp)) info = { level: null, effectiveLevel: null, parts: null, subwords: [], isHsk: false, transparent: false };
  else {
    const chars = [...simp];
    const parts = segmentHan(simp, dict, 'hsk');
    const subwords = parts ?? segmentHan(simp, dict, 'partial')!.filter((p) => dict.isHsk(p));
    const charLevels = chars.map((c) => dict.charLevel(c));
    const charsKnown = charLevels.every((l) => l !== null);
    const allow = TRANSPARENT.has(simp);
    if (parts || charsKnown || allow) {
      const levels = parts
        ? parts.map((p) => dict.level(p)!)
        : charsKnown
          ? (charLevels as number[])
          : subwords.map((p) => dict.level(p)!);
      const level = levels.length ? Math.max(...levels) : 1;
      const transparent =
        allow ||
        chars.length === 1 ||
        chars.length >= 3 ||
        simp.endsWith('们') ||
        chars.some((ch) => FUNCTION_CHARS.has(ch)) ||
        isReduplication(simp, dict);
      info = { level, effectiveLevel: transparent ? level : null, parts, subwords, isHsk: false, transparent };
    } else {
      info = { level: null, effectiveLevel: null, parts: null, subwords, isHsk: false, transparent: false };
    }
  }
  cache.set(word, info);
  return info;
}

/** HSK words a text contains (compounds contribute the HSK words inside them). */
export function hskWordsIn(text: string, dict: Dictionary): string[] {
  const out: string[] = [];
  for (const t of segment(text, dict)) {
    if (t.kind !== 'word') continue;
    out.push(...wordInfo(dict, t.text).subwords);
  }
  return out;
}

/**
 * The HSK level needed to read a piece of text: the highest level of any word
 * in it. Returns Infinity if some word isn't covered by the HSK lists at all.
 */
export function textLevel(text: string, dict: Dictionary): number {
  let max = 0;
  for (const t of segment(text, dict)) {
    if (t.kind !== 'word') continue;
    const { effectiveLevel } = wordInfo(dict, t.text);
    if (effectiveLevel === null) return Infinity;
    max = Math.max(max, effectiveLevel);
  }
  return max;
}

/** Split text into sentences (keeps the closing punctuation). */
export function sentences(text: string): string[] {
  const out: string[] = [];
  const re = /[^。！？!?…\n]+[。！？!?…]*[”」』）)]*|\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const s = m[0].trim();
    if (s) out.push(s);
  }
  return out;
}
