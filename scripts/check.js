// Checks that need no judgement. Every saved reading must pass checkReading.
import { pinyin } from "pinyin-pro";
import {
  align,
  dictionary,
  editions,
  findPhrase,
  membership,
  tokenize,
} from "../language.js";

export const levels = membership(editions["2.0"]);
const han = /\p{Script=Han}/u;
const plain = (syllable) =>
  syllable
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300\u0301\u0304\u030c]/g, "")
    .normalize("NFC");

export const draftWords = (zh) =>
  tokenize(zh)
    .filter((t) => t.word)
    .map((t) => [t.w, t.py]);

// Split a word the dictionary does not have, so that tapping it finds an entry.
function splitUnknown([w, py], names) {
  const chars = [...w],
    syllables = py.split(" ");
  if (
    chars.length === 1 ||
    dictionary[w] ||
    names.includes(w) ||
    syllables.length !== chars.length
  )
    return [[w, py]];
  const parts = [];
  for (let at = 0; at < chars.length; ) {
    let end = chars.length;
    while (end > at + 1 && !dictionary[chars.slice(at, end).join("")]) end--;
    parts.push([
      chars.slice(at, end).join(""),
      syllables.slice(at, end).join(" "),
    ]);
    at = end;
  }
  return parts;
}
export function normalizeWords(words, names = []) {
  return words
    .map(({ w, py }) => [
      w.trim(),
      py.normalize("NFC").toLowerCase().replace(/['’]/g, " ").trim(),
    ])
    .filter(([w]) => han.test(w))
    // 啊 is often said as ya, wa or na. Dictionaries write it as a.
    .map(([w, py]) => [w, w === "啊" ? py.replace(/^(ya|wa|na|nga|ra|za)$/, "a") : py])
    .flatMap((word) => splitUnknown(word, names));
}
// Agents sometimes return a sentence one character at a time. Keep their pinyin
// and take the word boundaries from an earlier version or the dictionary draft.
export function restoreWords(words, boundaries) {
  if (words.some(([w]) => [...w].length > 1)) return words;
  if (
    words.map(([w]) => w).join("") !== boundaries.map(([w]) => w).join("")
  )
    return words;
  let at = 0;
  return boundaries.map(([w]) => {
    const syllables = words.slice(at, at + [...w].length).map(([, py]) => py);
    at += syllables.length;
    return [w, syllables.join(" ")];
  });
}
// One syllable for each character. Erhua is a separate "r", as in the dictionary.
export function checkWords(zh, words) {
  align(zh, words);
  for (const [w, py] of words) {
    const chars = [...w],
      syllables = py.split(" ");
    if (chars.length !== syllables.length)
      throw Error(w + " needs one syllable per character, got " + py);
    chars.forEach((c, i) => {
      if (c === "儿" && syllables[i] === "r") return;
      const readings = pinyin(c, { multiple: true, type: "array" }).map(plain);
      for (const [form] of dictionary[c] ?? []) readings.push(plain(form));
      if (dictionary[w])
        for (const [form] of dictionary[w])
          readings.push(plain(form.split(" ")[i] ?? ""));
      if (!readings.includes(plain(syllables[i])))
        throw Error(c + " in " + w + " is not read " + syllables[i]);
    });
  }
  return words;
}
// Every sense the dictionary lists for a word, in one numbered list.
export const sensesOf = (w) => [
  ...new Set((dictionary[w] ?? []).flatMap(([, senses]) => senses)),
];
export function checkMeanings({ zh, words, phrases = [] }) {
  for (const [w, , en, sense] of words) {
    if (!en?.trim()) throw Error(w + " has no meaning in: " + zh);
    if (sense && !sensesOf(w).includes(sense))
      throw Error("The dictionary has no such sense of " + w + ": " + sense);
  }
  for (const [w, en] of phrases)
    if (!en?.trim() || !findPhrase(zh, align(zh, words), w).length)
      throw Error("A phrase does not match the sentence: " + w);
}
const charsByLevel = [1, 2, 3, 4, 5, 6].map(
  (level) =>
    new Set(
      [...levels].filter(([, l]) => l <= level).flatMap(([w]) => [...w]),
    ),
);
// Interjections carry little meaning, and natural speech needs them.
const interjections = new Set(
  "哈 哈哈 哈哈哈 嗯 嗯嗯 哦 噢 哇 哎 唉 哎呀 哎哟 咦 喂 嘿 啦 嘛 呀 哟".split(" "),
);
// Common spoken forms that the HSK 2.0 file leaves out, by the level at which a
// learner knows them. These never earn target-word credit.
const commonForms = new Map(
  [
    "吃饭 上学 今年 你们 他们 她们 哪儿 那儿 这儿 点儿 一点儿 有点儿 上面 下面 里面",
    "它们 外面 这边 那边",
    "这么 那么",
  ].flatMap((forms, i) => forms.split(" ").map((w) => [w, i + 1])),
);

// A listed word has its own level, even when the reader knows its characters.
// For unlisted words, allow familiar single characters (说 from 说话) and
// compounds that can be split into familiar words, such as 电影 + 票.
const levelOf = (w) => levels.get(w) ?? commonForms.get(w);
function familiar(w, level) {
  if (levelOf(w)) return levelOf(w) <= level;
  if (interjections.has(w) || /^[零〇一二三四五六七八九十百千万两]+$/.test(w)) return true;
  if ([...w].length === 1) return charsByLevel[level - 1].has(w);
  const ends = new Set([0]);
  for (const start of ends)
    for (let end = start + 1; end <= w.length; end++)
      if (levelOf(w.slice(start, end)) <= level) ends.add(end);
  return ends.has(w.length);
}

export function wordsAboveLevel(sentences, level, names = []) {
  // The tokenizer splits names such as 西安, so they are taken out first. A
  // listed word or a single character cannot be excused as a name.
  const known = names
    .filter((n) => [...n].length > 1 && !levels.has(n))
    .sort((a, b) => b.length - a.length);
  const words = sentences
    .flatMap((s) => draftWords(known.reduce((zh, n) => zh.replaceAll(n, "，"), s.zh)))
    .map(([w]) => w);
  const above = words.filter(
    (w) => !familiar(w, level) && (levels.has(w) || !names.includes(w)),
  );
  return { above: [...new Set(above)], share: above.length / (words.length || 1) };
}

export function levelIssues(reading, level, names = []) {
  const body = reading.paragraphs.flat();
  const words = body.flatMap((s) => draftWords(s.zh)).map(([w]) => w);
  const { above, share } = wordsAboveLevel(body, level, names);
  const title = wordsAboveLevel([{ zh: reading.title }], level, names);
  const issues = [];
  if (title.above.length) issues.push("Simplify the title: " + title.above.join(" "));
  if (share > 0.05 || above.length > Math.ceil(words.length / 40))
    issues.push("Replace difficult vocabulary: " + above.join(" "));
  const target = new Set(words.filter((w) => levels.get(w) === level && !interjections.has(w)));
  if (body.length >= 6 && target.size < 2)
    issues.push("Use at least two different HSK " + level + " words in the body");
  return issues;
}

export function checkChinese(reading) {
  const sentences = reading.paragraphs.flat();
  if (!sentences.length) throw Error("The reading is empty");
  if (!han.test(reading.title)) throw Error("The title is not Chinese");
  for (const { zh } of sentences)
    if (!han.test(zh) || zh !== zh.trim() || /[,?!;]/.test(zh))
      throw Error("Use Chinese text and full-width punctuation: " + zh);
}
// A note quotes the text. Parts may be separated, as in 一边……一边……
export function noteMatches(note, reading) {
  const source = [
    reading.title,
    ...reading.paragraphs.flat().map((s) => s.zh),
  ].join("\n");
  const parts = note.zh.match(/\p{Script=Han}+/gu) ?? [];
  return parts.length > 0 && parts.every((part) => source.includes(part));
}
export function checkReading(reading) {
  checkChinese(reading);
  if (!/^[a-z0-9-]+$/.test(reading.id)) throw Error("Invalid reading ID");
  if (!(reading.level >= 1 && reading.level <= 6)) throw Error("Invalid level");
  if (!reading.english?.trim()) throw Error("The title has no translation");
  const { title, titleWords, titlePhrases } = reading;
  if (!titleWords?.length) throw Error("The title has no words");
  checkWords(title, titleWords);
  checkMeanings({ zh: title, words: titleWords, phrases: titlePhrases });
  const sentences = reading.paragraphs.flat();
  // Meanings are added to a whole reading at once.
  const explained = sentences.some((s) => s.words.some((word) => word[2]));
  for (const { zh, en, words, phrases } of sentences) {
    if (!/[a-z0-9]/i.test(en ?? "")) throw Error("No translation: " + zh);
    checkWords(zh, words);
    if (explained) checkMeanings({ zh, words, phrases });
  }
  for (const note of reading.notes) {
    if (!note.en?.trim()) throw Error("Incomplete note");
    if (!noteMatches(note, reading))
      throw Error("A note is about text that is not in the reading: " + note.zh);
  }
  return reading;
}
// One sentence per line keeps corrections readable in Git.
export function format(reading) {
  const { titleWords, titlePhrases, paragraphs, notes, ...rest } = reading;
  const block = (rows) =>
    rows.map((row) => "      " + JSON.stringify(row)).join(",\n");
  return (
    JSON.stringify(rest, null, 2).slice(0, -2) +
    (titleWords === undefined ? "" : ',\n  "titleWords": ' + JSON.stringify(titleWords)) +
    (titlePhrases === undefined ? "" : ',\n  "titlePhrases": ' + JSON.stringify(titlePhrases)) +
    ',\n  "paragraphs": [\n' +
    paragraphs.map((p) => "    [\n" + block(p) + "\n    ]").join(",\n") +
    '\n  ],\n  "notes": [\n' +
    block(notes) +
    "\n  ]\n}\n"
  );
}
