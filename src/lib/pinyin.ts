/**
 * Pinyin helpers: numeric ⇄ tone marks, normalisation for search.
 */

const TONE_MARKS: Record<string, string[]> = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

const MARKED_TO_PLAIN: Record<string, [string, number]> = {};
for (const [base, marks] of Object.entries(TONE_MARKS)) {
  marks.forEach((m, i) => {
    MARKED_TO_PLAIN[m] = [base, i + 1];
    MARKED_TO_PLAIN[m.toUpperCase()] = [base.toUpperCase(), i + 1];
  });
}

/** Convert one numeric syllable ("hao3", "lu:4", "r5") to tone marks ("hǎo", "lǜ", "r"). */
export function syllableToMarks(syl: string): string {
  const m = /^([a-zA-ZüÜ:]+?)([1-5])?$/.exec(syl);
  if (!m) return syl;
  let body = m[1].replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü');
  const tone = m[2] ? Number(m[2]) : 5;
  if (tone === 5 || tone === 0) return body;
  const lower = body.toLowerCase();
  let idx = -1;
  if (lower.includes('a')) idx = lower.indexOf('a');
  else if (lower.includes('e')) idx = lower.indexOf('e');
  else if (lower.includes('ou')) idx = lower.indexOf('o');
  else {
    for (let i = lower.length - 1; i >= 0; i--) {
      if ('aeiouü'.includes(lower[i])) {
        idx = i;
        break;
      }
    }
  }
  if (idx < 0) return body; // e.g. "m2", "ng2" — leave as is
  const ch = body[idx];
  const marks = TONE_MARKS[ch.toLowerCase()];
  if (!marks) return body;
  const marked = ch === ch.toUpperCase() ? marks[tone - 1].toUpperCase() : marks[tone - 1];
  body = body.slice(0, idx) + marked + body.slice(idx + 1);
  return body;
}

/** "ni3 hao3" → "nǐ hǎo". Keeps separators such as spaces, commas and "·". */
export function numToMarks(num: string): string {
  return num
    .split(/(\s+|,|·)/)
    .map((part) => (/^[a-zA-ZüÜ:]+[1-5]?$/.test(part) ? syllableToMarks(part) : part))
    .join('');
}

/** Split numeric pinyin into syllables ("ni3 hao3" → ["ni3","hao3"]). */
export function numSyllables(num: string): string[] {
  return num.split(/\s+/).filter(Boolean);
}

/** Remove tone marks and digits: "Nǐ hǎo" / "ni3 hao3" → "ni hao". ü becomes "v". */
export function toPlain(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC')) {
    const mapped = MARKED_TO_PLAIN[ch];
    out += mapped ? mapped[0] : ch;
  }
  return out
    .replace(/[1-5]/g, '')
    .replace(/u:|ü|Ü/g, 'v')
    .toLowerCase();
}

/** Key used for tone-insensitive search: "Nǐ hǎo" → "nihao". */
export function plainKey(s: string): string {
  return toPlain(s).replace(/[^a-zv]/g, '');
}

/** Key used for tone-sensitive search: "ni3hao3" or "nǐ hǎo" → "nǐhǎo". */
export function markedKey(s: string): string {
  const withMarks = /[1-5]/.test(s) ? numToMarks(s.replace(/([1-5])(?=[a-zA-Z])/g, '$1 ')) : s;
  return withMarks
    .normalize('NFC')
    .toLowerCase()
    .replace(/u:|v/g, 'ü')
    .replace(/[^a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/g, '');
}

/** Does the string contain tone information (marks or digits)? */
export function hasToneInfo(s: string): boolean {
  return /[1-5]/.test(s) || /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i.test(s.normalize('NFC'));
}

/** Tone number (1–5) of each syllable in numeric pinyin. */
export function tonesOf(num: string): number[] {
  return numSyllables(num).map((s) => {
    const m = /([1-5])$/.exec(s);
    return m ? Number(m[1]) : 5;
  });
}

/** Replace the tone of syllable i in numeric pinyin. */
export function withTone(num: string, i: number, tone: number): string {
  const syl = numSyllables(num);
  syl[i] = syl[i].replace(/[1-5]$/, '') + tone;
  return syl.join(' ');
}

export const TONE_COLORS = ['', 'tone-1', 'tone-2', 'tone-3', 'tone-4', 'tone-5'];
