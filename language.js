import { readFileSync, readdirSync } from "node:fs";
import { pinyin } from "pinyin-pro";

const data = new URL("./data/", import.meta.url);
export const read = (name) => JSON.parse(readFileSync(new URL(name, data)));
export const dictionary = Object.assign(
  Object.create(null),
  read("dictionary.json"),
);
export const editions = Object.fromEntries(
  readdirSync(data)
    .filter((x) => x.startsWith("edition-"))
    .map((x) => [x.slice(8, -5), read(x)]),
);
// Written form is the identity. Keep the earliest level within an edition.
export function membership(rows) {
  const map = new Map();
  for (const [word, level] of rows)
    map.set(word, Math.min(level, map.get(word) ?? Infinity));
  return map;
}
// 还 is huán in 还书 and 把书还给我, but hái in 还给我写信, where 给 is followed
// by a person and what was done for them.
function isReturn(before, after) {
  if (/^还[书车钱债]/.test(after)) return true;
  if (!after.startsWith("还给")) return false;
  const doneFor = /^还给[你您我他她它]们?(?![们的了吧吗呢啊呀就])\p{Script=Han}/u;
  return /把[^，。！？；]*$/.test(before) || !doneFor.test(after);
}
const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
const han = /\p{Script=Han}/u;
export const fold = (s) =>
  s
    .toLowerCase()
    .replaceAll("ü", "v")
    .normalize("NFD")
    .replace(/u\p{M}*\u0308/gu, "v")
    .replace(/\p{M}|[\s'1-5]/gu, "");
export function tokenize(sentence) {
  const parts = [...segmenter.segment(sentence)];
  const syllables = pinyin(sentence, { type: "array", nonZh: "spaced" }),
    pron = new Map();
  let offset = 0;
  [...sentence].forEach((ch, i) => {
    pron.set(offset, syllables[i]);
    offset += ch.length;
  });
  const tokens = [];
  for (let i = 0; i < parts.length; i++) {
    let { index: start, segment: word } = parts[i],
      j = i;
    if (han.test(word)) {
      let probe = word;
      for (
        let k = i + 1;
        k < parts.length && probe.length < 8 && han.test(parts[k].segment);
        k++
      ) {
        probe += parts[k].segment;
        if (Object.hasOwn(dictionary, probe)) {
          word = probe;
          j = k;
        }
      }
    }
    const push = (w, at) => {
      let forms = dictionary[w] ?? [];
      const preferred =
        w === "还"
          ? isReturn(sentence.slice(0, at), sentence.slice(at))
            ? "huán"
            : "hái"
          : w === "行" && sentence.slice(at - 1, at) === "银"
            ? "háng"
            : null;
      const context = Array.from({ length: w.length }, (_, i) =>
        pron.get(at + i),
      )
        .filter(Boolean)
        .join(" ");
      const py =
        preferred ??
        forms.find(
          (f) => f[0].replaceAll(" ", "") === context.replaceAll(" ", ""),
        )?.[0] ??
        context;
      tokens.push({ w, at, end: at + w.length, py, word: han.test(w) });
    };
    if (han.test(word) && !dictionary[word] && word.length > 1) {
      let at = 0;
      const pieces = [];
      while (at < word.length) {
        let end = word.length;
        while (end > at + 1 && !dictionary[word.slice(at, end)]) end--;
        pieces.push([word.slice(at, end), start + at]);
        at = end;
      }
      if (
        pieces.some(([w]) => w.length > 1) ||
        pieces.every(([w]) => dictionary[w])
      )
        for (const [w, i] of pieces) push(w, i);
      else push(word, start);
    } else push(word, start);
    i = j;
  }
  return tokens;
}
// Library files store each Hanzi word with audited pinyin: [["还", "huán"], ...].
// Everything between those words is punctuation, digits or Latin text.
export function align(sentence, words) {
  const tokens = [];
  let at = 0;
  const gap = () => {
    const start = at;
    while (at < sentence.length && !han.test(sentence.slice(at, at + 1))) at++;
    if (at > start)
      tokens.push({
        w: sentence.slice(start, at),
        at: start,
        end: at,
        py: "",
        word: false,
      });
  };
  for (const [w, py, en, sense] of words) {
    gap();
    if (!w || !sentence.startsWith(w, at))
      throw Error("Words do not match sentence: " + sentence);
    tokens.push({
      w,
      at,
      end: at + w.length,
      py,
      word: true,
      ...(en ? { en } : {}),
      ...(sense ? { sense } : {}),
    });
    at += w.length;
  }
  gap();
  if (at !== sentence.length)
    throw Error("Words do not match sentence: " + sentence);
  return tokens;
}
// Every place where a phrase covers two or more whole words.
export function findPhrase(sentence, tokens, phrase) {
  const places = [];
  for (
    let at = sentence.indexOf(phrase);
    at !== -1;
    at = sentence.indexOf(phrase, at + 1)
  ) {
    const end = at + phrase.length;
    const inside = tokens.filter((t) => t.word && t.at >= at && t.end <= end);
    if (
      inside.length > 1 &&
      inside[0].at === at &&
      inside.at(-1).end === end
    )
      places.push({ at, end });
  }
  return places;
}
// A sentence is [zh, en] or a library object {zh, en, speaker, words, phrases}.
export function prepare(id, paras, levels, level) {
  let n = 0,
    total = 0,
    inside = 0;
  const body = paras.map((p) =>
    p.map((sentence) => {
      const { zh, en, speaker, words, phrases = [] } = Array.isArray(sentence)
        ? { zh: sentence[0], en: sentence[1] }
        : sentence;
      const tokens = words ? align(zh, words) : tokenize(zh);
      for (const t of tokens.filter((t) => t.word)) {
        total++;
        if (levels.get(t.w) <= level) inside++;
      }
      return {
        id: id + "." + ++n,
        zh,
        en,
        tokens,
        ...(speaker ? { speaker } : {}),
        ...(phrases.length
          ? {
              phrases: phrases.flatMap(([w, meaning]) =>
                findPhrase(zh, tokens, w).map((place) => ({
                  w,
                  en: meaning,
                  ...place,
                })),
              ),
            }
          : {}),
      };
    }),
  );
  return { body, total, inside };
}
export const library = readdirSync(new URL("library/", data))
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => read("library/" + name));

// Counts how often the library uses each dictionary entry of a word.
const uses = new Map();
for (const { paragraphs } of library)
  for (const { words = [] } of paragraphs.flat())
    for (const [w, py, , sense] of words) {
      const forms = Object.hasOwn(dictionary, w) ? dictionary[w] : [];
      const form =
        forms.find((f) => f[0] === py && f[1].includes(sense)) ??
        forms.find((f) => f[0] === py);
      if (form) uses.set(form, (uses.get(form) ?? 0) + 1);
    }
// The dictionary often lists a rare entry first, such as 比 as a variant of
// another character. Put the entry the library uses most first, and rare ones
// last.
const rare =
  /^(?!erhua)(\w+ )*variant of |^surname |^used in |^\(?(old|archaic|literary)\b/i;
const rank = (form) =>
  uses.get(form) ?? (rare.test(form[1][0]) ? -1 : 0);
export const formsOf = (w) =>
  Object.hasOwn(dictionary, w)
    ? [...dictionary[w]].sort((a, b) => rank(b) - rank(a))
    : [];
