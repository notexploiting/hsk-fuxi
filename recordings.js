import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// Recordings are made by scripts/record.js, or downloaded in packs.
export const recordingsDir = join(process.env.DATA_DIR || "var", "recordings");
// The dictionary writes ü as "u:" in places and spaces its pinyin differently.
export const plainPinyin = (py) =>
  py.toLowerCase().normalize("NFC").replaceAll("u:", "ü").replace(/[\s˙]/g, "");
const fileName = (...parts) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24) +
  ".m4a";
// The text is part of the name, so a corrected sentence is recorded again.
export const sentenceFile = (reading, speaker, zh) =>
  fileName("sentence", reading, speaker || "", zh);
export const wordFile = (w, py) => fileName("word", w, plainPinyin(py));
export function recording(file) {
  const path = join(recordingsDir, file);
  return existsSync(path) ? readFileSync(path) : null;
}

// A pack is a tar file of recordings attached to a GitHub release. data/recordings.json
// lists the packs, oldest first. A later pack replaces files of an earlier one.
export const packsFile = new URL("./data/recordings.json", import.meta.url);
export const packs = JSON.parse(readFileSync(packsFile));
const release =
  "https://github.com/notexploiting/luludu/releases/download/recordings";
// Written after a pack is unpacked. It lists the files in the pack.
export const packList = (pack) => join(recordingsDir, pack.file + ".txt");

export async function sha256(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}
function tar(args) {
  const result = spawnSync("tar", args, {
    encoding: "utf8",
    maxBuffer: 100_000_000,
  });
  if (result.error || result.status)
    throw Error("tar failed: " + (result.error?.message ?? result.stderr));
  return result.stdout;
}
// Downloads the packs this folder does not have yet.
export async function downloadRecordings() {
  const from = process.env.RECORDINGS_URL || release;
  if (from === "off") return;
  mkdirSync(recordingsDir, { recursive: true });
  for (const [i, pack] of packs.entries()) {
    if (existsSync(packList(pack))) continue;
    // This pack would replace corrected files, so unpack the later ones again.
    for (const later of packs.slice(i + 1)) rmSync(packList(later), { force: true });
    const size = Math.ceil(pack.size / 1_000_000);
    console.log(`Downloading recordings: ${pack.file}, ${size} MB`);
    const path = join(recordingsDir, pack.file + ".part");
    try {
      const res = await fetch(from + "/" + pack.file);
      if (!res.ok) throw Error("HTTP " + res.status);
      await pipeline(Readable.fromWeb(res.body), createWriteStream(path));
      if ((await sha256(path)) !== pack.sha256)
        throw Error("The file differs from the published one");
      // The checksum was right, so the file names in the pack can be trusted.
      tar(["-xof", path, "-C", recordingsDir]);
      writeFileSync(packList(pack), tar(["-tf", path]));
    } finally {
      rmSync(path, { force: true });
    }
    console.log("Recordings are ready: " + pack.file);
  }
}
// The app works without recordings, so a failed download only waits.
export async function keepRecordingsCurrent() {
  try {
    await downloadRecordings();
  } catch (e) {
    console.error(`Recordings: ${e.message}. Trying again in 10 minutes.`);
    setTimeout(keepRecordingsCurrent, 600_000).unref();
  }
}
