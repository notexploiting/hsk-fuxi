/**
 * Multiple-choice questions generated from the word lists and your readings:
 * meaning, pronunciation (tone traps), listening and fill-in-the-blank.
 */
import type { Dictionary, HskWord } from './dict';
import { joinSyllables } from './dict';
import { numSyllables, tonesOf, withTone, plainKey } from './pinyin';

export type QType = 'meaning' | 'pinyin' | 'listen' | 'cloze';

export interface QuizQuestion {
  type: QType;
  word: string;
  /** for cloze: the sentence with a blank */
  sentence?: string;
  fullSentence?: string;
  options: string[];
  answer: number;
}

export type Rng = () => number;

export function seededRng(seed: number): Rng {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

export function shuffle<T>(arr: T[], rng: Rng = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick<T>(arr: T[], n: number, rng: Rng, exclude: (x: T) => boolean): T[] {
  return shuffle(arr.filter((x) => !exclude(x)), rng).slice(0, n);
}

function withOptions(correct: string, distractors: string[], rng: Rng) {
  const options = shuffle([correct, ...distractors.filter((d) => d !== correct)].slice(0, 4), rng);
  return { options, answer: options.indexOf(correct) };
}

function shortGloss(dict: Dictionary, w: string) {
  return dict.gloss(w, 2).replace(/\s*\([^)]*\)\s*/g, ' ').trim() || dict.gloss(w, 2);
}

/** Pinyin distractors: same syllables with a different tone (the classic trap), then other words. */
function pinyinOptions(dict: Dictionary, word: string, pool: HskWord[], rng: Rng): { options: string[]; answer: number } | null {
  const num = dict.bestNumeric(word);
  if (!num) return null;
  const correct = joinSyllables(num);
  const tones = tonesOf(num);
  const variants = new Set<string>();
  const syl = numSyllables(num);
  for (let tries = 0; tries < 20 && variants.size < 3; tries++) {
    const i = Math.floor(rng() * syl.length);
    const t = 1 + Math.floor(rng() * 4);
    if (t === tones[i]) continue;
    const v = joinSyllables(withTone(num, i, t));
    if (v !== correct) variants.add(v);
  }
  const others = pick(pool, 3, rng, (h) => h.simp === word || [...h.simp].length !== [...word].length).map((h) => h.readings[0].py);
  const distractors = [...variants].slice(0, 2).concat(others).slice(0, 3);
  return withOptions(correct, distractors, rng);
}

export function makeQuestion(
  dict: Dictionary,
  type: QType,
  word: string,
  pool: HskWord[],
  rng: Rng,
  sentence?: string,
): QuizQuestion | null {
  const len = [...word].length;
  const sameLen = pool.filter((h) => [...h.simp].length === len && h.simp !== word);
  switch (type) {
    case 'meaning': {
      const g = shortGloss(dict, word);
      if (!g) return null;
      const d = pick(pool, 6, rng, (h) => h.simp === word)
        .map((h) => shortGloss(dict, h.simp))
        .filter((x) => x && x !== g)
        .slice(0, 3);
      return { type, word, ...withOptions(g, d, rng) };
    }
    case 'pinyin': {
      const o = pinyinOptions(dict, word, pool, rng);
      return o ? { type, word, ...o } : null;
    }
    case 'listen': {
      const key = plainKey(dict.bestNumeric(word) ?? '');
      // prefer words that sound alike
      const alike = sameLen.filter((h) => plainKey(h.readings[0].num).slice(0, 2) === key.slice(0, 2));
      const d = [...pick(alike, 2, rng, () => false), ...pick(sameLen, 3, rng, () => false)].map((h) => h.simp);
      return { type, word, ...withOptions(word, [...new Set(d)].slice(0, 3), rng) };
    }
    case 'cloze': {
      if (!sentence || !sentence.includes(word)) return null;
      const d = pick(sameLen, 3, rng, () => false).map((h) => h.simp);
      return { type, word, sentence: sentence.replace(word, '＿'.repeat(len)), fullSentence: sentence, ...withOptions(word, d, rng) };
    }
  }
}

export function buildQuiz(
  dict: Dictionary,
  words: string[],
  opts: { types: QType[]; pool: HskWord[]; sentences?: Map<string, string>; n?: number; rng?: Rng },
): QuizQuestion[] {
  const rng = opts.rng ?? Math.random;
  const n = opts.n ?? 10;
  const out: QuizQuestion[] = [];
  for (const word of words) {
    if (out.length >= n) break;
    const sentence = opts.sentences?.get(word);
    const types = shuffle(opts.types, rng);
    // try cloze first when we have a sentence for the word
    if (sentence && opts.types.includes('cloze')) types.unshift('cloze');
    for (const t of types) {
      const q = makeQuestion(dict, t, word, opts.pool, rng, sentence);
      if (q) {
        out.push(q);
        break;
      }
    }
  }
  return out;
}
