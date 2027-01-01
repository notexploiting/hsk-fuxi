// Records every library sentence, word and character that has no recording yet.
//
//   list what is missing -> copy the list to RECORD_HOST -> record.py -> copy back
//
// Qwen3-TTS takes no pinyin. A word with several readings is therefore spelled
// with characters that have only the wanted sound: 掌 for 长 zhǎng.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pinyin } from "pinyin-pro";
import { dictionary, editions, library } from "../language.js";
import {
  plainPinyin,
  recordingsDir,
  sentenceFile,
  wordFile,
} from "../recordings.js";

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const voices = JSON.parse(readFileSync(here("voices.json")));
const han = /\p{Script=Han}/u;
const hasTone = (py) => /[\u0304\u0301\u030c\u0300]/.test(py.normalize("NFD"));
const usual = (c) => plainPinyin(pinyin(c));

// Gives each speaker in a reading a voice, and different voices while they last.
export function castVoices(speakers) {
  const cast = new Map();
  for (const speaker of speakers) {
    const kind = voices.speakers[speaker];
    // A guess can give a wife a man's voice.
    if (!kind) throw Error(`Set a voice for ${speaker} in scripts/voices.json`);
    const [age, gender] = kind.split(" ");
    const wanted = voices[age][gender];
    const used = [...cast.values()];
    cast.set(speaker, wanted.find((v) => !used.includes(v)) ?? wanted[0]);
  }
  return cast;
}
// Emoji, chat stickers such as [捂脸] and a speaker's stage directions such as
// （笑） are not read aloud.
export const spokenText = (zh, speaker) =>
  (speaker ? zh.replace(/（[^）]*）/g, "") : zh)
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D|@/gu, "")
    .replaceAll("+", "加号")
    // A long number is a code such as 240906 and is read digit by digit.
    .replace(/\d{5,}/g, (code) => [...code].map((d) => "零一二三四五六七八九"[d]).join(""))
    .trim();

// Common characters by their usual sound. Those with one reading come first.
const bySound = new Map();
const common = new Set(
  [...editions["2.0"]].sort((a, b) => a[1] - b[1]).flatMap(([w]) => [...w]),
);
for (const onlyOne of [true, false])
  for (const c of common) {
    if (!han.test(c)) continue;
    const one = pinyin(c, { multiple: true, type: "array" }).length === 1;
    if (one !== onlyOne) continue;
    if (!bySound.has(usual(c))) bySound.set(usual(c), []);
    bySound.get(usual(c)).push({ c, one });
  }
// Words that Qwen reads with another of their readings, written with characters
// of the same sound. A neutral tone by itself is said with the usual tone.
const spellings = {
  "上 shang": "上",
  "和 huo": "货",
  "区 oū": "欧",
  "差 cī": "疵",
  "扎 zā": "匝",
  "行家 hángjiā": "航家",
  "同行 tóngháng": "同航",
  "空地 kōngdì": "箜地",
  "播种 bōzhǒng": "拨肿",
  "供暖 gōngnuǎn": "工暖",
  "卷子 juǎnzi": "锩子",
  "为难 wéinán": "维男",
  "一晃 yīhuǎng": "依谎",
  "山冈 shāngāng": "山缸",
};
// No other character has these sounds. They are the end of a word that has.
const endings = {
  "得 děi": "非得",
  "着 zháo": "睡着",
};
// Without a better choice the character itself is used. record.py then rejects
// takes with the wrong sound or tone.
function sameSound(c, py) {
  const choices = bySound.get(py) ?? [];
  const own = usual(c) === py;
  if (own && pinyin(c, { multiple: true, type: "array" }).length === 1) return c;
  return choices.find((x) => x.one)?.c ?? (own ? c : (choices[0]?.c ?? c));
}
// The characters Qwen reads for a word.
export function spelling(w, py) {
  const key = w + " " + plainPinyin(py);
  if (spellings[key] ?? endings[key]) return spellings[key] ?? endings[key];
  const chars = [...w];
  if (chars.length === 1) return sameSound(w, plainPinyin(py));
  const readings = new Set((dictionary[w] ?? []).map((f) => plainPinyin(f[0])));
  const syllables = py.trim().split(/\s+/).map(plainPinyin);
  if (readings.size < 2 || syllables.length !== chars.length) return w;
  const expected = pinyin(w, { type: "array" }).map(plainPinyin);
  const spelled = chars.map((c, i) =>
    syllables[i] === expected[i] || !hasTone(syllables[i]) || "一不".includes(c)
      ? c
      : sameSound(c, syllables[i]),
  );
  return spelled.join("");
}

// Every recording is brought to one pace, so that a speed chosen in the reader
// sounds the same for characters, words and sentences. This gives the seconds
// of speech for each phrase between punctuation marks, without the pauses.
const isNeutral = (syllable) => !hasTone(syllable);
const syllableTime = (syllable) =>
  /^r5?$/.test(syllable) ? 0 : isNeutral(syllable) ? 0.145 : 0.19;
const round = (seconds) => Math.round(seconds * 1000) / 1000;
export function phraseTimes(zh, words, speaker) {
  const syllables = words.flatMap(([, py]) => py.trim().split(/\s+/));
  const times = [];
  let time = 0,
    silent = false;
  for (const c of zh) {
    if (c === "[" || (speaker && c === "（")) silent = true;
    const syllable = han.test(c) ? syllables.shift() : null;
    if (!silent && syllable) time += syllableTime(syllable);
    // Digits and letters have no pinyin. Each is about one syllable.
    if (!silent && /[0-9A-Za-z]/.test(c)) time += 0.19;
    if (/[，。？！；：、…—]/.test(c) && time) {
      times.push(time);
      time = 0;
    }
    if (c === "]" || c === "）") silent = false;
  }
  if (time) times.push(time);
  // The last syllable before a pause is longer.
  return times.map((t) => round(t + 0.15));
}
// The dictionary writes some words without spaces, such as bùyǔ for 不予.
function syllablesOf(w, py) {
  const syllables = py.trim().split(/\s+/);
  if (syllables.length >= [...w].length) return syllables;
  const all = pinyin(w, { type: "array" });
  return /r5?$/.test(py) ? [...all.slice(0, -1), "r"] : all;
}
// A word by itself is said a little slower than in a sentence.
export const wordTime = (py) =>
  round(py.trim().split(/\s+/).reduce((sum, s) => sum + syllableTime(s), 0.3));

export function sentenceJobs(readings) {
  const jobs = [];
  for (const { id, paragraphs } of readings) {
    const sentences = paragraphs.flat();
    const cast = castVoices(
      new Set(sentences.map((s) => s.speaker).filter(Boolean)),
    );
    for (const { speaker, zh, words } of sentences) {
      const say = spokenText(zh, speaker);
      if (!han.test(say)) continue;
      jobs.push({
        file: sentenceFile(id, speaker, zh),
        kind: "sentence",
        say,
        phrases: phraseTimes(zh, words, speaker),
        voice: speaker ? cast.get(speaker) : voices.narrator,
        style: speaker
          ? "像日常聊天一样自然地说。"
          : "自然、清楚地朗读。",
      });
    }
  }
  return jobs;
}
export function wordJobs(pairs) {
  const jobs = new Map();
  for (const [w, py] of pairs) {
    if (![...w].every((c) => han.test(c)) || !py) continue;
    const file = wordFile(w, py);
    if (jobs.has(file)) continue;
    // bú is how 不 sounds before a fourth tone. By itself 不 is bù.
    const alone = w === "不" ? "bù" : py;
    const one = [...w].length === 1;
    jobs.set(file, {
      file,
      kind: one ? "character" : "word",
      say: spelling(w, alone) + "。",
      word: w,
      ending: w + " " + plainPinyin(alone) in endings,
      py: plainPinyin(alone),
      syllables: syllablesOf(w, alone),
      phrases: [wordTime(syllablesOf(w, alone).join(" "))],
      voice: voices.word,
      style: one
        ? "用标准普通话，清楚、平稳地读出这个字，语速适中。"
        : "用标准普通话，清楚、自然地读出这个词，语速适中。",
    });
  }
  return [...jobs.values()];
}
export function allJobs() {
  const words = wordJobs([
    ...library.flatMap((r) =>
      r.paragraphs.flat().flatMap((s) => s.words.map(([w, py]) => [w, py])),
    ),
    ...library.flatMap((r) => r.titleWords ?? []),
    ...Object.entries(dictionary).flatMap(([w, forms]) =>
      forms.map((f) => [w, f[0]]),
    ),
  ]);
  return [...sentenceJobs(library), ...words];
}

function run(command, args) {
  const { status, error } = spawnSync(command, args, { stdio: "inherit" });
  if (error || status) throw Error(command + " failed");
}
export function record({ start = true } = {}) {
  const host = process.env.RECORD_HOST;
  const ssh = process.env.RECORD_SSH || "ssh";
  const folder = "Projects/hsk-fuxi-recordings";
  mkdirSync(recordingsDir, { recursive: true });
  const collect = () =>
    run("rsync", ["-a", "-e", ssh, `${host}:${folder}/out/`, recordingsDir + "/"]);
  if (host && !start) collect();
  const jobs = allJobs().filter(
    (job) => !existsSync(join(recordingsDir, job.file)),
  );
  const list = join(recordingsDir, "jobs.json");
  writeFileSync(list, JSON.stringify(jobs));
  const count = (kind) => jobs.filter((j) => j.kind === kind).length;
  console.log(
    `Missing: ${count("sentence")} sentences, ${count("word")} words, ${count("character")} characters.`,
  );
  if (!start || !jobs.length) return;
  if (!host) throw Error("Set RECORD_HOST in .env");
  run("rsync", ["-a", "-e", ssh, list, here("record.py"), `${host}:${folder}/`]);
  const [program, ...options] = ssh.split(" ");
  run(program, [
    ...options,
    host,
    `cd ${folder} && HF_HOME=$PWD/hf caffeinate -i .venv/bin/python record.py jobs.json out`,
  ]);
  collect();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  record({ start: !process.argv.includes("--collect") });
}
