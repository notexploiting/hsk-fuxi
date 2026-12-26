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
    let kind = voices.speakers[speaker];
    if (!kind) {
      kind = cast.size % 2 ? "young male" : "young female";
      console.log(`No voice is set for ${speaker}. Using ${kind}.`);
    }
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

export function sentenceJobs(readings) {
  const jobs = [];
  for (const { id, paragraphs } of readings) {
    const sentences = paragraphs.flat();
    const cast = castVoices(
      new Set(sentences.map((s) => s.speaker).filter(Boolean)),
    );
    for (const { speaker, zh } of sentences) {
      const say = spokenText(zh, speaker);
      if (!han.test(say)) continue;
      jobs.push({
        file: sentenceFile(id, speaker, zh),
        kind: "sentence",
        say,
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
      py: plainPinyin(alone),
      voice: voices.word,
      style: one
        ? "用标准普通话，清楚、平稳、稍慢地读出这个字。"
        : "用标准普通话，清楚、自然地读出这个词。",
    });
  }
  return [...jobs.values()];
}
export function allJobs() {
  const words = wordJobs([
    ...library.flatMap((r) =>
      r.paragraphs.flat().flatMap((s) => s.words.map(([w, py]) => [w, py])),
    ),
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
