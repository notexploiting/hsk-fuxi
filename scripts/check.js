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
// The HSK list has 说话 but not 说. A word is within the level when it is listed
// or when all its characters appear in listed words.
export function wordsAboveLevel(sentences, level, names = []) {
  const words = sentences.flatMap((s) => draftWords(s.zh)).map(([w]) => w);
  const above = words.filter(
    (w) =>
      !(levels.get(w) <= level) &&
      !interjections.has(w) &&
      ![...w].every((c) => charsByLevel[level - 1].has(c)) &&
      !names.some((name) => name.includes(w)),
  );
  return { above: [...new Set(above)], share: above.length / words.length };
}
export const maxAbove = [0.1, 0.08, 0.08, 0.08, 0.1, 0.15];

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
  const { paragraphs, notes, ...rest } = reading;
  const block = (rows) =>
    rows.map((row) => "      " + JSON.stringify(row)).join(",\n");
  return (
    JSON.stringify(rest, null, 2).slice(0, -2) +
    ',\n  "paragraphs": [\n' +
    paragraphs.map((p) => "    [\n" + block(p) + "\n    ]").join(",\n") +
    '\n  ],\n  "notes": [\n' +
    block(notes) +
    "\n  ]\n}\n"
  );
}
