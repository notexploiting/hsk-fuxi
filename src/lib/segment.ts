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
  // Give HSK words such as 不客气 a fallback count when the corpus omits them.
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

type SegmentationMode = 'dictionary' | 'hsk' | 'hskWithFallback';

/**
 * Work from right to left. At each character, add each candidate's cost to the
 * cheapest split of the remaining text and record where the winning word ends.
 * In 今天天气很好, compare 天 plus the best split of 气很好 with 天气 plus the
 * best split of 很好. 天气 wins, leaving 很 / 好. At 今, 今天 wins and leaves
 * 天气 / 很 / 好, so the complete split is 今天 / 天气 / 很 / 好.
 */
function segmentHan(run: string, dict: Dictionary, mode: SegmentationMode = 'dictionary'): string[] | null {
  const chars = [...run];
  const maxLength = Math.min(dict.maxWordLength, 8);
  const bestCost = new Float64Array(chars.length + 1).fill(Infinity);
  const wordEnd = new Int32Array(chars.length + 1).fill(-1);
  bestCost[chars.length] = 0;
  for (let start = chars.length - 1; start >= 0; start--) {
    let word = '';
    for (let end = start + 1; end <= chars.length && end - start <= maxLength; end++) {
      word += chars[end - 1];
      let cost: number;
      if (mode === 'dictionary') {
        if (end - start > 1 && (!dict.has(word) || NEVER_WORD.has(word))) continue;
        cost = wordCost(dict, word);
      } else if (dict.isHsk(word)) {
        cost = 1;
      } else if (mode === 'hskWithFallback' && end === start + 1) {
        cost = 2;
      } else {
        continue;
      }

      const total = cost + bestCost[end];
      if (total < bestCost[start]) {
        bestCost[start] = total;
        wordEnd[start] = end;
      }
    }
  }

  if (!Number.isFinite(bestCost[0])) return null;
  const words: string[] = [];
  for (let start = 0; start < chars.length; start = wordEnd[start]) {
    words.push(chars.slice(start, wordEnd[start]).join(''));
  }
  return words;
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
  /** HSK list level or an estimate based on the word's parts or characters. */
  level: number | null;
  /** Level used for study difficulty. Opaque compounds such as 外卖 have no effective level. */
  effectiveLevel: number | null;
  /** Full HSK split, or the canonical entry for a list word. */
  parts: string[] | null;
  /** HSK words found even when some characters cannot be matched to list words. */
  subwords: string[];
  /** True for a list entry or a spelling matched to one through 儿. */
  isHsk: boolean;
  /** True for list entries and compounds the app treats as understandable from their parts. */
  transparent: boolean;
}

/** Characters that suggest a compound is understandable from its parts. */
const FUNCTION_CHARS = new Set(
  '不没了的得地个一二两三四五六七八九十百千万零这那哪们着过很太也都就还吗呢吧啊么些每几来去完给见到'.split(''),
);

/** Common combinations treated as understandable from their parts. */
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

const infoCache = new WeakMap<Dictionary, { cedictLoaded: boolean; words: Map<string, WordInfo> }>();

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
  // CC-CEDICT adds traditional mappings and can change how a word is split.
  let cache = infoCache.get(dict);
  if (!cache || cache.cedictLoaded !== dict.cedictLoaded) {
    cache = { cedictLoaded: dict.cedictLoaded, words: new Map() };
    infoCache.set(dict, cache);
  }
  const cached = cache.words.get(word);
  if (cached) return cached;

  const info = analyzeWord(dict, word);
  cache.words.set(word, info);
  return info;
}

function analyzeWord(dict: Dictionary, word: string): WordInfo {
  const simp = dict.toSimplified(word);
  // 玩儿 can match 玩, and 一点 can match 一点儿.
  const entry =
    dict.hsk(simp) ??
    (simp.length > 1 && simp.endsWith('儿') ? dict.hsk(simp.slice(0, -1)) : undefined) ??
    (simp.length > 1 ? dict.hsk(simp + '儿') : undefined);
  if (entry) {
    return { level: entry.level, effectiveLevel: entry.level, parts: [entry.simp], subwords: [entry.simp], isHsk: true, transparent: true };
  }
  if (!hasHan(simp)) {
    return { level: null, effectiveLevel: null, parts: null, subwords: [], isHsk: false, transparent: false };
  }

  const chars = [...simp];
  const parts = segmentHan(simp, dict, 'hsk');
  const subwords = parts ?? segmentHan(simp, dict, 'hskWithFallback')!.filter((part) => dict.isHsk(part));
  const charLevels = chars.map((char) => dict.charLevel(char));
  const allCharsInListWords = charLevels.every((level) => level !== null);
  const listedAsTransparent = TRANSPARENT.has(simp);
  if (!parts && !allCharsInListWords && !listedAsTransparent) {
    return { level: null, effectiveLevel: null, parts: null, subwords, isHsk: false, transparent: false };
  }

  // Estimate difficulty from the hardest part, or from character levels when
  // only the characters occur on the lists. Allowlisted forms can use partial matches.
  const levels = parts
    ? parts.map((part) => dict.level(part)!)
    : allCharsInListWords
      ? charLevels
      : subwords.map((part) => dict.level(part)!);
  const level = levels.length ? Math.max(...levels) : 1;
  const transparent =
    listedAsTransparent ||
    chars.length === 1 ||
    chars.length >= 3 ||
    simp.endsWith('们') ||
    chars.some((char) => FUNCTION_CHARS.has(char)) ||
    isReduplication(simp, dict);
  return { level, effectiveLevel: transparent ? level : null, parts, subwords, isHsk: false, transparent };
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
 * in it. Returns Infinity if any word has no effective level.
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
