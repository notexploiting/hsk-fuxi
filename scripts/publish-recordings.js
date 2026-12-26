// Puts new recordings in a pack and attaches it to the GitHub release that
// every installation downloads from. Runs on macOS and needs the gh command.
import { spawnSync } from "node:child_process";
import { existsSync, rmSync, statSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  downloadRecordings,
  packList,
  packs,
  packsFile,
  recordingsDir,
  sha256,
} from "../recordings.js";
import { allJobs } from "./record.js";

function run(command, args) {
  const { status, error } = spawnSync(command, args, {
    stdio: "inherit",
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });
  if (error || status) throw Error(command + " failed");
}
await downloadRecordings();
// File name -> when its newest pack was made or downloaded here.
const published = new Map();
for (const pack of packs) {
  const time = statSync(packList(pack)).mtimeMs;
  for (const file of readFileSync(packList(pack), "utf8").trim().split("\n"))
    published.set(file, time);
}
const files = allJobs()
  .map((job) => job.file)
  .filter((file) => {
    const path = join(recordingsDir, file);
    if (!existsSync(path)) return false;
    // A file changed since then was recorded again.
    return !published.has(file) || statSync(path).mtimeMs > published.get(file);
  })
  .sort();
if (!files.length) console.log("No new recordings.");
else {
  const pack = { file: `recordings-${packs.length + 1}.tar` };
  const path = join(recordingsDir, pack.file);
  const list = join(recordingsDir, "publish.txt");
  writeFileSync(list, files.join("\n") + "\n");
  try {
    // Leaves out this computer's user name and macOS file details.
    run("tar", [
      ...["--format", "ustar", "--no-xattrs", "--no-mac-metadata"],
      ...["--uid", "0", "--gid", "0", "--uname", "", "--gname", ""],
      ...["-cf", path, "-C", recordingsDir, "-T", list],
    ]);
    pack.size = statSync(path).size;
    pack.sha256 = await sha256(path);
    run("gh", ["release", "upload", "recordings", path]);
    writeFileSync(packsFile, JSON.stringify([...packs, pack], null, 2) + "\n");
    writeFileSync(packList(pack), files.join("\n") + "\n");
  } finally {
    rmSync(path, { force: true });
    rmSync(list, { force: true });
  }
  console.log(`Published ${files.length} recordings in ${pack.file}.`);
  console.log("Commit data/recordings.json so that installations download it.");
}
