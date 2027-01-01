// Command line for the reading pipeline. See "Generate library readings" in README.md.
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createAsk } from "./agents.js";
import { checkReading, format, levels } from "./check.js";
import { explainTitles, lengths, produce, Rejected, styles } from "./pipeline.js";
import { choosePlots } from "./plots.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const config = JSON.parse(readFileSync("scripts/agents.json"));
const topics = readFileSync("scripts/topics.txt", "utf8").trim().split("\n");
const { values: options } = parseArgs({
  options: {
    level: { type: "string", default: "1" },
    topic: { type: "string" },
    style: { type: "string" },
    length: { type: "string", default: "medium" },
    count: { type: "string", default: "1" },
    jobs: { type: "string", default: "1" },
    audit: { type: "string", multiple: true },
    explain: { type: "string", multiple: true },
    titles: { type: "string" },
    resume: { type: "boolean", default: false },
  },
});
const level = Number(options.level),
  count = Number(options.count),
  jobs = Number(options.jobs);
if (!(Number.isInteger(level) && level >= 1 && level <= 6))
  throw Error("--level must be 1 to 6");
if (!(count >= 1 && jobs >= 1)) throw Error("--count and --jobs must be 1 or more");
if (options.style && !styles[options.style])
  throw Error("--style must be one of " + Object.keys(styles).join(", "));
if (!lengths[options.length])
  throw Error("--length must be one of " + Object.keys(lengths).join(", "));

const libraryDir = "data/library/",
  workDir = "var/pipeline/",
  rejectedDir = "var/rejected/",
  finishedDir = "var/finished/";
for (const dir of [libraryDir, workDir, rejectedDir, finishedDir])
  mkdirSync(dir, { recursive: true });
const readJson = (path) => JSON.parse(readFileSync(path));
function save(state) {
  const path = workDir + state.reading.id + ".json";
  writeFileSync(path + ".tmp", JSON.stringify(state, null, 1));
  renameSync(path + ".tmp", path);
}
const readLibrary = () =>
  readdirSync(libraryDir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => readJson(libraryDir + name));
const pick = (items) => items[Math.floor(Math.random() * items.length)];

// Choose the least used topic, and practice words that no reading contains yet.
const inProgress = [];
function newState(turn) {
  const library = readLibrary();
  const sameLevel = [
    ...library.filter((r) => r.level === level),
    ...inProgress,
  ];
  const uses = (topic) => sameLevel.filter((r) => r.topic === topic).length;
  const fewest = Math.min(...topics.map(uses));
  const topic = options.topic ?? pick(topics.filter((t) => uses(t) === fewest));
  const seen = new Set(
    library.flatMap((r) =>
      r.paragraphs.flat().flatMap((s) => s.words.map(([w]) => w)),
    ),
  );
  const atLevel = [...levels].filter(([, l]) => l === level).map(([w]) => w);
  const unseen = atLevel.filter((w) => !seen.has(w));
  const pool = unseen.length >= 12 ? unseen : atLevel;
  const targets = pool.sort(() => Math.random() - 0.5).slice(0, 12);
  const reading = {
    id: "hsk" + level + "-" + randomBytes(4).toString("hex"),
    level,
    style: options.style ?? pick(Object.keys(styles)),
    topic,
  };
  inProgress.push(reading);
  return {
    turn,
    reading,
    request: {
      level,
      topic,
      style: reading.style,
      length: options.length,
      targets,
      avoid: sameLevel
        .map((r) => r.title)
        .filter(Boolean)
        .slice(-60),
    },
  };
}
// An existing reading skips the writing step and gets new pinyin.
function auditState(id, turn) {
  const { agents, ...reading } = readJson(libraryDir + id + ".json");
  for (const s of reading.paragraphs.flat()) {
    delete s.words;
    delete s.phrases;
  }
  return {
    turn,
    reading,
    agents: { writer: agents?.writer ?? "claude" },
    names: [
      ...new Set(reading.paragraphs.flat().map((s) => s.speaker)),
    ].filter(Boolean),
    done: ["write"],
  };
}
// An existing reading keeps its text and pinyin and gets new meanings.
function explainState(id, turn) {
  const { agents = {}, ...reading } = readJson(libraryDir + id + ".json");
  delete agents.meanings;
  for (const s of reading.paragraphs.flat()) {
    s.words = s.words.map(([w, py]) => [w, py]);
    delete s.phrases;
  }
  return { turn, reading, agents, done: ["write", "edit", "judge", "annotate", "audit"] };
}

async function prepareTitleBatch(batch, ask) {
  const names = batch.flatMap((r) => r.paragraphs.flat().map((s) => s.speaker))
    .filter(Boolean);
  const agents = await explainTitles(batch, names, { ask, config });
  for (const reading of batch) {
    reading.agents ??= {};
    reading.agents.title = agents;
    checkReading(reading);
  }
  for (const reading of batch) {
    const path = libraryDir + reading.id + ".json";
    writeFileSync(path + ".tmp", format(reading));
    renameSync(path + ".tmp", path);
    console.log(reading.title + " (" + reading.id + ")");
    for (const [word, pinyin, meaning] of reading.titleWords)
      console.log("  " + word + " " + pinyin + " " + meaning);
  }
}

async function prepareTitles(id) {
  if (!/^[a-z0-9-]+$/.test(id)) throw Error("--titles needs a reading ID or all");
  const readings = id === "all"
    ? readLibrary().filter((r) => r.titleWords === undefined)
        .sort((a, b) => a.id.localeCompare(b.id))
    : [readJson(libraryDir + id + ".json")];
  const batchSize = 10;
  let next = 0;
  let failed = false;
  async function worker() {
    while (!failed && next < readings.length) {
      const batch = readings.slice(next, next + batchSize);
      next += batchSize;
      const label = "titles " + batch[0].id;
      const ask = createAsk(config.agents, (message) => console.log(label + ": " + message));
      try {
        await prepareTitleBatch(batch, ask);
      } catch (error) {
        failed = true;
        console.error(label + ": " + error.message);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs, Math.ceil(readings.length / batchSize)) }, worker));
  if (failed) process.exitCode = 1;
}

// Start at a random writer, so that separate runs of one reading use them all.
const firstTurn = Math.floor(Math.random() * config.writers.length);
const queue = [];
const updatingTitles = options.titles !== undefined;
if (updatingTitles) await prepareTitles(options.titles);
else if (options.resume)
  for (const name of readdirSync(workDir).filter((n) => n.endsWith(".json")))
    queue.push(() => readJson(workDir + name));
else if (options.audit) {
  const ids = options.audit.includes("all")
    ? readLibrary()
        .filter((r) => !r.agents?.auditor)
        .map((r) => r.id)
    : options.audit;
  ids.forEach((id, i) => queue.push(() => auditState(id, i)));
} else if (options.explain) {
  const ids = options.explain.includes("all")
    ? readLibrary()
        .filter((r) => !r.agents?.meanings)
        .map((r) => r.id)
    : options.explain;
  ids.forEach((id, i) => queue.push(() => explainState(id, i)));
} else {
  const states = Array.from({ length: count }, (_, i) => newState(firstTurn + i));
  const ask = createAsk(config.agents, (message) => console.log("plots: " + message));
  await choosePlots(states, readLibrary(), { ask, config });
  for (const state of states) {
    // Saved now, so that --resume can also start those that have to wait.
    save(state);
    queue.push(() => state);
  }
}

const total = queue.length;
const results = { saved: 0, rejected: 0, stopped: 0 };
async function worker() {
  let next;
  while ((next = queue.shift())) {
    const state = next();
    const id = state.reading.id;
    const log = (message) => console.log(id + ": " + message);
    save(state);
    let finished = state.done?.length ?? 0;
    try {
      const reading = await produce(state, {
        config,
        save: (s) => {
          save(s);
          // A long step also saves its progress.
          if (s.done.length > finished) log(s.done.at(-1) + " done");
          finished = s.done.length;
        },
        ask: createAsk(config.agents, log),
      });
      writeFileSync(libraryDir + id + ".json", format(reading));
      // The finished state lists every correction and its reason.
      renameSync(workDir + id + ".json", finishedDir + id + ".json");
      results.saved++;
      log("saved " + reading.title + " (" + state.log.length + " corrections)");
    } catch (e) {
      if (e instanceof Rejected) {
        state.rejected = e.message;
        writeFileSync(rejectedDir + id + ".json", JSON.stringify(state, null, 1));
        rmSync(workDir + id + ".json");
        results.rejected++;
        log("rejected. " + e.message);
      } else {
        save(state);
        results.stopped++;
        log("stopped, use --resume to continue. " + e.message);
      }
    }
  }
}
if (!updatingTitles) {
  await Promise.all(Array.from({ length: Math.min(jobs, total) }, worker));
  console.log(
    `${results.saved} saved, ${results.rejected} rejected, ${results.stopped} stopped`,
  );
  if (results.stopped) process.exitCode = 1;
  // A new process, because this one read the library before the new readings.
  if (results.saved && process.env.RECORD_HOST)
    spawnSync(process.execPath, ["scripts/record.js"], { stdio: "inherit" });
}
