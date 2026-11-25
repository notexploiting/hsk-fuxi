/**
 * Dictionary: HSK word lists (levelled) + CC-CEDICT (everything else).
 *
 * CC-CEDICT has ~120k entries, so lines are kept as raw strings and only
 * parsed when a word is actually looked up.
 */
import { numToMarks, numSyllables, plainKey, markedKey } from './pinyin';

export interface Reading {
  /** Tone-marked pinyin, syllables joined the way a word is written ("bàba"). */
  py: string;
  /** Numeric pinyin, space separated ("ba4 ba5"). */
  num: string;
  defs: string[];
}

export interface HskWord {
  simp: string;
  trad: string;
  level: number;
  /** Frequency rank (lower = more common). 0 = unknown. */
  freq: number;
  readings: Reading[];
}

export interface CedictEntry {
  simp: string;
  trad: string;
  num: string;
  py: string;
  defs: string[];
  /** Proper noun (capitalised pinyin) — names, places, surnames. */
  proper: boolean;
}

export interface HskData {
  standard: string;
  name: string;
  source: string;
  levels: Record<string, number>;
  /** sum of all corpus counts (for word probabilities) */
  corpusTotal?: number;
  words: [string, string, number, number, [string, string, string][], number?][];
}

/** Readings to use for a standalone character when context can't decide. */
const PREFERRED_READING: Record<string, string> = {
  了: 'le', 的: 'de', 地: 'de', 得: 'de', 着: 'zhe', 过: 'guo4', 还: 'hai2', 只: 'zhi3', 都: 'dou1',
  长: 'chang2', 行: 'xing2', 和: 'he2', 为: 'wei4', 要: 'yao4', 好: 'hao3', 少: 'shao3', 种: 'zhong3',
  觉: 'jue2', 乐: 'le4', 便: 'bian4', 差: 'cha4', 教: 'jiao1', 分: 'fen1', 发: 'fa1', 么: 'me',
  吗: 'ma', 呢: 'ne', 吧: 'ba', 啊: 'a', 呀: 'ya', 啦: 'la', 嘛: 'ma', 哪: 'na3', 那: 'na4', 一: 'yi1',
  不: 'bu4', 看: 'kan4', 空: 'kong1', 数: 'shu4', 当: 'dang1', 重: 'zhong4', 中: 'zhong1', 给: 'gei3',
  难: 'nan2', 正: 'zheng4', 更: 'geng4', 喝: 'he1', 转: 'zhuan3', 片: 'pian4', 兴: 'xing4', 血: 'xue4',
  哦: 'o4', 哈: 'ha1', 喂: 'wei4', 角: 'jiao3', 倒: 'dao4', 假: 'jia3', 调: 'diao4', 相: 'xiang1',
  应: 'ying1', 系: 'xi4', 处: 'chu4', 将: 'jiang1', 朝: 'chao2', 传: 'chuan2', 弹: 'tan2', 待: 'dai4',
  曲: 'qu3', 卡: 'ka3', 量: 'liang4', 似: 'si4', 结: 'jie2', 恶: 'e4', 省: 'sheng3', 参: 'can1',
  冲: 'chong1', 背: 'bei4', 薄: 'bao2', 宿: 'su4', 盛: 'sheng4', 降: 'jiang4', 大: 'da4', 爸: 'ba4',
  妈: 'ma1', 哥: 'ge1', 姐: 'jie3', 弟: 'di4', 妹: 'mei4', 谁: 'shei2', 嗯: 'en4', 哎: 'ai1',
};

/** Join numeric syllables into one written word: "xi1 an1" → "xī'ān". */
export function joinSyllables(num: string): string {
  const syl = numSyllables(num).map((s) => numToMarks(s));
  return syl
    .map((s, i) => (i > 0 && /^[aeoāáǎàēéěèōóǒò]/i.test(s) ? `'${s}` : s))
    .join('');
}

/** "fen1zhong1" → "fen1 zhong1" */
function spaceNumeric(num: string): string {
  return num.replace(/([1-5])(?=[a-zA-Z])/g, '$1 ').trim();
}

export class Dictionary {
  readonly standard: string;
  readonly standardName: string;
  readonly levelCounts: Record<number, number>;
  private hskBySimp = new Map<string, HskWord>();
  /** char → lowest HSK level of any list word containing it */
  private charLevels = new Map<string, number>();
  private tradToSimp = new Map<string, string>();
  /** All HSK words grouped by level. */
  readonly byLevel = new Map<number, HskWord[]>();

  private cedictLines: string[] = [];
  /** word (simp or trad) → line index or indices */
  private cedictIndex = new Map<string, number | number[]>();
  private parsedCache = new Map<number, CedictEntry>();
  private pinyinKeys: { plain: string[]; marked: string[] } | null = null;
  /** corpus counts (jieba) for segmentation */
  private counts = new Map<string, number>();
  readonly corpusTotal: number;
  cedictLoaded = false;
  maxWordLength = 4;

  constructor(hsk: HskData) {
    this.standard = hsk.standard;
    this.standardName = hsk.name;
    this.levelCounts = Object.fromEntries(Object.entries(hsk.levels).map(([k, v]) => [Number(k), v]));
    this.corpusTotal = hsk.corpusTotal ?? 6e7;
    for (const [simp, trad, level, freq, readings, count] of hsk.words) {
      if (count) this.counts.set(simp, count);
      const word: HskWord = {
        simp,
        trad,
        level,
        freq,
        readings: readings.map(([py, num, defs]) => ({
          py,
          num: spaceNumeric(num),
          defs: defs ? defs.split(/;\s*/).filter(Boolean) : [],
        })),
      };
      this.hskBySimp.set(simp, word);
      if (trad && trad !== simp) this.tradToSimp.set(trad, simp);
      if (!this.byLevel.has(level)) this.byLevel.set(level, []);
      this.byLevel.get(level)!.push(word);
      this.maxWordLength = Math.max(this.maxWordLength, simp.length);
      for (const ch of simp) {
        const cur = this.charLevels.get(ch);
        if (cur === undefined || level < cur) this.charLevels.set(ch, level);
      }
    }
  }

  /** Lowest HSK level of a list word containing this character (simplified or traditional). */
  charLevel(ch: string): number | null {
    return this.charLevels.get(ch) ?? this.charLevels.get(this.tradToSimp.get(ch) ?? '') ?? null;
  }

  /** Add CC-CEDICT data (the compact text produced by scripts/build-data.mjs). */
  addCedict(text: string) {
    const lines = text.split('\n');
    this.cedictLines = lines;
    const add = (key: string, i: number) => {
      const cur = this.cedictIndex.get(key);
      if (cur === undefined) this.cedictIndex.set(key, i);
      else if (typeof cur === 'number') this.cedictIndex.set(key, [cur, i]);
      else cur.push(i);
    };
    const simplified = new Set<string>(this.hskBySimp.keys());
    const tradPairs: [string, string][] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line || line.charCodeAt(0) === 35 /* # */) continue;
      const t1 = line.indexOf('\t');
      const t2 = line.indexOf('\t', t1 + 1);
      const simp = line.slice(0, t1);
      const trad = line.slice(t1 + 1, t2);
      add(simp, i);
      simplified.add(simp);
      const t4 = line.lastIndexOf('\t');
      if (t4 > t2 && t4 < line.length - 1) {
        const c = Number(line.slice(t4 + 1));
        if (c > (this.counts.get(simp) ?? 0)) this.counts.set(simp, c);
      }
      if (trad && trad !== simp) {
        add(trad, i);
        tradPairs.push([trad, simp]);
      }
    }
    // Map traditional → simplified, but never remap a form that is itself a
    // simplified headword (e.g. 和, 干, 发 appear as "traditional" of variants).
    for (const [trad, simp] of tradPairs) {
      if (!simplified.has(trad) && !this.tradToSimp.has(trad)) this.tradToSimp.set(trad, simp);
    }
    this.maxWordLength = 8;
    this.cedictLoaded = true;
    // Rebuild the pinyin index on the next request. Its keys align with cedictLines.
    this.pinyinKeys = null;
  }

  private parseLine(i: number): CedictEntry {
    let e = this.parsedCache.get(i);
    if (e) return e;
    const [simp, trad, num, defs = ''] = this.cedictLines[i].split('\t');
    e = {
      simp,
      trad: trad || simp,
      num,
      py: joinSyllables(num),
      defs: defs.split('/').filter(Boolean),
      proper: /^[A-Z]/.test(num),
    };
    this.parsedCache.set(i, e);
    return e;
  }

  /** How often the word appears in a large corpus (0 = unknown). */
  count(word: string): number {
    return this.counts.get(word) ?? 0;
  }

  /** Simplified form of a word (handles traditional input). */
  toSimplified(word: string): string {
    if (this.hskBySimp.has(word)) return word;
    const s = this.tradToSimp.get(word);
    if (s) return s;
    // character by character fallback for traditional text
    if (word.length > 1) {
      let changed = false;
      const out = [...word].map((ch) => {
        const c = this.tradToSimp.get(ch);
        if (c && c !== ch) changed = true;
        return c ?? ch;
      });
      if (changed) return out.join('');
    }
    return word;
  }

  /** Is this string a dictionary word (HSK or CC-CEDICT, simplified or traditional)? */
  has(word: string): boolean {
    return this.hskBySimp.has(word) || this.cedictIndex.has(word) || this.tradToSimp.has(word);
  }

  hsk(word: string): HskWord | undefined {
    return this.hskBySimp.get(word) ?? this.hskBySimp.get(this.toSimplified(word));
  }

  isHsk(word: string): boolean {
    return this.hsk(word) !== undefined;
  }

  /** HSK list level after normalizing the spelling. Compound estimates live in wordInfo. */
  level(word: string): number | null {
    return this.hsk(word)?.level ?? null;
  }

  /** CC-CEDICT entries for a word, common (lower-case) readings first. */
  entries(word: string): CedictEntry[] {
    let idx = this.cedictIndex.get(word);
    if (idx === undefined) {
      const s = this.toSimplified(word);
      if (s !== word) idx = this.cedictIndex.get(s);
    }
    if (idx === undefined) return [];
    const list = (typeof idx === 'number' ? [idx] : idx).map((i) => this.parseLine(i));
    return list.sort((a, b) => Number(a.proper) - Number(b.proper) || surnamePenalty(a) - surnamePenalty(b));
  }

  /** Whether every CC-CEDICT entry for this word is a proper noun. */
  isProperOnly(word: string): boolean {
    const e = this.entries(word);
    return e.length > 0 && e.every((x) => x.proper);
  }

  /** Best single reading (numeric pinyin) for a word shown without context. */
  bestNumeric(word: string): string | null {
    const simp = this.toSimplified(word);
    if (simp.length === 1 && PREFERRED_READING[simp]) {
      const p = PREFERRED_READING[simp];
      return /[1-5]$/.test(p) ? p : p + '5';
    }
    const h = this.hskBySimp.get(simp);
    if (h) return h.readings[0].num;
    const e = this.entries(simp);
    if (e.length) return e[0].num;
    return null;
  }

  /**
   * Tone-marked pinyin for each character of `word` (aligned 1:1 when
   * possible). Falls back to char-by-char readings for unknown words.
   */
  pinyinPerChar(word: string): string[] {
    const chars = [...word];
    const num = this.bestNumeric(word);
    if (num) {
      const syl = numSyllables(num);
      if (syl.length === chars.length) return syl.map((s) => numToMarks(s));
      // erhua: 一点儿 "yi1 dian3 r5" has 3 syllables for 3 chars — handled above;
      // otherwise squash into the first slot
      if (chars.length === 1) return [numToMarks(syl.join(' '))];
    }
    return chars.map((ch) => {
      const n = this.bestNumeric(ch);
      return n ? numToMarks(n) : '';
    });
  }

  /** Written pinyin for a word ("bàba", "xī'ān"). */
  pinyin(word: string): string {
    const simp = this.toSimplified(word);
    const h = this.hskBySimp.get(simp);
    if (h && !(simp.length === 1 && PREFERRED_READING[simp])) return h.readings[0].py;
    const num = this.bestNumeric(simp);
    if (num) return joinSyllables(num);
    return this.pinyinPerChar(simp).join('');
  }

  /** Short English gloss, used in lists and quizzes. */
  gloss(word: string, max = 3): string {
    const h = this.hsk(word);
    if (h && h.readings[0].defs.length) return h.readings[0].defs.slice(0, max).join('; ');
    const e = this.entries(word);
    if (e.length) return e[0].defs.slice(0, max).join('; ');
    return '';
  }

  /** All HSK words up to (and including) a level. */
  wordsUpTo(level: number): HskWord[] {
    const out: HskWord[] = [];
    for (let l = 1; l <= level; l++) out.push(...(this.byLevel.get(l) ?? []));
    return out;
  }

  allHsk(): IterableIterator<HskWord> {
    return this.hskBySimp.values();
  }

  get levels(): number[] {
    return [...this.byLevel.keys()].sort((a, b) => a - b);
  }

  /* ----------------------------- search ----------------------------- */

  /** Iterate CC-CEDICT words (simplified) — used by search. */
  forEachCedict(fn: (simp: string, lineIndex: number) => void) {
    for (let i = 0; i < this.cedictLines.length; i++) {
      const line = this.cedictLines[i];
      if (!line || line.charCodeAt(0) === 35) continue;
      fn(line.slice(0, line.indexOf('\t')), i);
    }
  }

  cedictLine(i: number): string {
    return this.cedictLines[i];
  }

  entryAt(i: number): CedictEntry {
    return this.parseLine(i);
  }

  /** Lazily built pinyin search keys for every CC-CEDICT line. */
  pinyinIndex() {
    if (!this.pinyinKeys) {
      const plain: string[] = new Array(this.cedictLines.length);
      const marked: string[] = new Array(this.cedictLines.length);
      for (let i = 0; i < this.cedictLines.length; i++) {
        const line = this.cedictLines[i];
        if (!line || line.charCodeAt(0) === 35) {
          plain[i] = marked[i] = '';
          continue;
        }
        const num = line.split('\t')[2];
        plain[i] = plainKey(num);
        marked[i] = markedKey(num);
      }
      this.pinyinKeys = { plain, marked };
    }
    return this.pinyinKeys;
  }
}

function surnamePenalty(e: CedictEntry): number {
  return e.defs.length && /^(surname|variant)/i.test(e.defs[0]) ? 1 : 0;
}
