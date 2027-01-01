import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
  cpSync,
  symlinkSync,
  statSync,
} from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";

const tmp = mkdtempSync(join(tmpdir(), "luludu-tests-"));
process.env.DATA_DIR = join(tmp, "unit");
const { editions, membership, dictionary, tokenize, fold, align, prepare } =
  await import("../core.js");
const { library } = await import("../language.js");
const adapters = await import("../providers.js");
const {
  downloadRecordings,
  packs,
  recording,
  recordingsDir,
  sentenceFile,
  wordFile,
} = await import("../recordings.js");
const {
  allJobs,
  castVoices,
  phraseTimes,
  sentenceJobs,
  spelling,
  spokenText,
  wordTime,
} = await import("../scripts/record.js");
const article = {
  title: "早上",
  english: "Morning",
  paragraphs: [[{ zh: "今天下雨。", en: "It is raining today." }]],
};
let child,
  url,
  mock,
  attempt = 0;
async function api(path, body = {}) {
  const res = await fetch(url + "/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  assert.equal(res.ok, true, JSON.stringify(json).slice(0, 100));
  return json;
}
async function port(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}
async function start() {
  const probe = http.createServer();
  const n = await port(probe);
  await new Promise((r) => probe.close(r));
  url = "http://127.0.0.1:" + n;
  child = spawn(process.execPath, ["server.js"], {
    cwd: join(tmp, "app"),
    env: {
      ...process.env,
      DATA_DIR: join(tmp, "volume"),
      PORT: String(n),
      RECORDINGS_URL: "off",
    },
    stdio: "inherit",
  });
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(url + "/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await delay(50);
  }
  throw Error("Startup failed");
}
before(async () => {
  const app = join(tmp, "app");
  mkdirSync(app);
  for (const f of [
    "anki.js",
    "core.js",
    "language.js",
    "login.js",
    "providers.js",
    "recordings.js",
    "server.js",
    "data",
    "public",
    "package.json",
  ])
    cpSync(resolve(f), join(app, f), { recursive: true });
  symlinkSync(resolve("node_modules"), join(app, "node_modules"), "dir");
  writeFileSync(
    join(app, "data/edition-fixture.json"),
    JSON.stringify([["学生", 4]]),
  );
  mock = http.createServer(async (req, res) => {
    let requestBody = "";
    for await (const chunk of req) requestBody += chunk;
    if (requestBody.includes("delayed-fixture")) await delay(300);
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/tags")
      return res.end(JSON.stringify({ models: [{ name: "fixture" }] }));
    attempt++;
    res.end(
      JSON.stringify({
        message: {
          content: attempt === 4 ? "malformed" : JSON.stringify(article),
        },
      }),
    );
  });
  await port(mock);
  await start();
});
after(async () => {
  if (child) {
    child.kill();
    await once(child, "exit");
  }
  await new Promise((r) => mock.close(r));
  rmSync(tmp, { recursive: true, force: true });
});
test("a new version gives every image a new address", async () => {
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  let count = 0;
  for (const page of ["/", "/style.css", "/manifest.webmanifest"]) {
    const text = await (await fetch(url + page)).text();
    for (const [address] of text.matchAll(/\/[\w-]+\.(svg|png|webp)[^"]*/g)) {
      assert.ok(address.endsWith("?v=" + version), page + " has " + address);
      const res = await fetch(url + address);
      assert.equal(res.status, 200, address);
      assert.match(res.headers.get("content-type"), /^image\//);
      count++;
    }
  }
  assert.equal(count, 6);
});
test("manifest counts, definitions, stable written forms, tone and English search", async () => {
  const rows = editions["2.0"];
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((i) => rows.filter((r) => r[1] === i).length),
    [150, 150, 299, 601, 1300, 2500],
  );
  assert.equal(membership(rows).size, 4993);
  for (const [w] of rows)
    assert.ok(dictionary[w].some(([p, d]) => p && d.length));
  for (const q of ["银行", "yínháng", "yin hang", "bank"])
    assert.ok(
      (await api("vocab", { level: 3, q, state: "" })).rows.some(
        (r) => r.w === "银行",
      ),
    );
  assert.equal(fold("lǜ"), "lv");
});
test("offsets, punctuation, repeated words and contextual readings", () => {
  const s = "学生，学生去银行还钱，他还在。",
    tokens = tokenize(s);
  assert.equal(tokens.map((t) => t.w).join(""), s);
  for (const t of tokens) assert.equal(s.slice(t.at, t.end), t.w);
  assert.deepEqual(
    tokens.filter((t) => t.w === "学生").map((t) => t.at),
    [0, 3],
  );
  assert.deepEqual(
    tokens.filter((t) => t.w === "还").map((t) => t.py),
    ["huán", "hái"],
  );
  assert.ok(tokens.some((t) => t.w === "银行"));
  assert.ok(tokens.some((t) => !t.word));
});
test("a word and a phrase keep their meaning in the sentence", () => {
  const zh = "闻起来很香，看起来也香。";
  const { body } = prepare(
    "x",
    [
      [
        {
          zh,
          en: "It smells good and looks good too.",
          words: [
            ["闻", "wén", "to smell", "to smell"],
            ["起来", "qǐ lai", "seems, when sensed"],
            ["很", "hěn", "very", "very"],
            ["香", "xiāng", "fragrant", "fragrant"],
            ["看", "kàn", "to look"],
            ["起来", "qǐ lai", "seems, when sensed"],
            ["也", "yě", "also"],
            ["香", "xiāng", "appetizing"],
          ],
          phrases: [["闻起来", "smells (a certain way)"]],
        },
      ],
    ],
    membership(editions["2.0"]),
    3,
  );
  const [s] = body[0];
  assert.equal(s.tokens[0].en, "to smell");
  assert.equal(s.tokens[0].sense, "to smell");
  assert.equal(s.tokens[1].sense, undefined);
  assert.deepEqual(s.phrases, [
    { w: "闻起来", en: "smells (a certain way)", at: 0, end: 3 },
  ]);
});
test("schema rejects missing or unaligned sentences", () => {
  assert.deepEqual(adapters.validate(JSON.stringify(article)), {
    ...article,
    paragraphs: [[["今天下雨。", "It is raining today."]]],
  });
  for (const raw of [
    "null",
    "[]",
    "{}",
    '{"title":"x"}',
    JSON.stringify({ ...article, title: "Chinese title" }),
    JSON.stringify({
      ...article,
      paragraphs: [[{ zh: "你好。", en: "English translation" }]],
    }),
    JSON.stringify({
      ...article,
      paragraphs: [[{ zh: "你好。再见。", en: "Hello." }]],
    }),
    JSON.stringify({ ...article, paragraphs: [[["你好", ""]]] }),
  ])
    assert.throws(() => adapters.validate(raw));
});
test("four adapter contracts use model IDs, authenticate and parse real API shapes", async () => {
  const original = global.fetch;
  try {
    for (const [provider, payload, modelData] of [
      [
        "Ollama",
        { message: { content: "result" } },
        { models: [{ name: "m" }] },
      ],
      [
        "OpenAI",
        { output: [{ content: [{ text: "result" }] }] },
        { data: [{ id: "m" }] },
      ],
      [
        "Gemini",
        { candidates: [{ content: { parts: [{ text: "result" }] } }] },
        {
          models: [
            {
              name: "models/m",
              supportedGenerationMethods: ["generateContent"],
            },
          ],
        },
      ],
      [
        "Claude",
        { content: [{ type: "text", text: "result" }] },
        { data: [{ id: "m" }] },
      ],
    ]) {
      if (provider !== "Ollama") adapters.saveKey(provider, "fixture-secret");
      global.fetch = async (url, opts) => {
        if (provider !== "Ollama")
          assert.ok(
            Object.values(opts.headers).some((h) =>
              String(h).includes("fixture-secret"),
            ),
          );
        if (opts.body) {
          assert.ok(opts.body.includes("prompt"));
          assert.ok(opts.body.includes('"m"') || String(url).includes("/m:"));
        }
        return Response.json(opts.body ? payload : modelData);
      };
      const p = { provider, model: "m", ollama: "http://localhost" };
      assert.equal(await adapters.provider(p, "prompt"), "result");
      assert.deepEqual(await adapters.provider(p), ["m"]);
    }
    global.fetch = async () => new Response("", { status: 429 });
    await assert.rejects(
      adapters.provider({ provider: "OpenAI", model: "m" }, "p"),
      /Rate limit/,
    );
    global.fetch = async () => {
      throw Error("network");
    };
    await assert.rejects(
      adapters.provider({ provider: "Claude", model: "m" }, "p"),
      /unreachable/,
    );
  } finally {
    global.fetch = original;
  }
});
test("partial batch retry preserves completed IDs", async () => {
  await api("save", {
    ollama: "http://127.0.0.1:" + mock.address().port,
    model: "fixture",
  });
  assert.deepEqual(await api("models"), ["fixture"]);
  await api("generate", { level: 3, length: 3, topic: "", quantity: 5 });
  async function settled() {
    for (let i = 0; i < 100; i++) {
      const jobs = await api("jobs");
      if (!jobs.some((j) => ["Queued", "Generating"].includes(j.status)))
        return jobs;
      await delay(20);
    }
    throw Error("Batch did not finish");
  }
  const first = await settled();
  assert.equal(first.filter((j) => j.status === "Saved").length, 4);
  const id = first.find((j) => j.status === "Failed").id;
  await api("retry", { id });
  await api("retry", { id });
  assert.equal((await settled()).filter((j) => j.status === "Saved").length, 5);
  assert.equal(attempt, 6);
  assert.equal(
    (await api("library", { level: 0, q: "早上", status: "" })).rows.filter(
      (r) => r.title === "早上",
    ).length,
    5,
  );
});
test("a generated title is split automatically", async () => {
  const { rows } = await api("library", { level: 0, q: article.title, status: "" });
  const { id } = rows.find((r) => r.title === article.title);
  const { titleSentence } = await api("read", { id });
  assert.equal(titleSentence.en, article.english);
  const words = titleSentence.tokens.filter((t) => t.word);
  assert.deepEqual(words.map((t) => t.w), ["早上"]);
  assert.ok(words[0].py);
  assert.equal(words[0].en, undefined);
});
test("exposure, independent characters, FSRS, edition switch, backup restore and upgrade persistence", async () => {
  const w = "学生",
    id = "starter-3",
    r = await api("read", { id }),
    position = r.body[0][1].id;
  await api("word", { w, context: "学生来了。", exposure: true });
  assert.equal((await api("word", { w })).state, "New");
  for (const c of w) await api("charKnow", { c, known: true });
  assert.equal((await api("word", { w })).known, 0);
  await api("rate", { w, rating: 3 });
  await api("known", { w, known: true });
  await api("known", { w, known: false });
  assert.equal((await api("word", { w })).state, "Learning");
  await api("status", { id, status: "Read" });
  await api("position", { id, position });
  await api("save", { edition: "fixture", level: 4 });
  assert.equal((await api("word", { w })).level, 4);
  await api("key", { provider: "OpenAI", key: "NEVER-IN-EXPORT" });
  const backup = await api("backup");
  assert.ok(!JSON.stringify(backup).includes("NEVER-IN-EXPORT"));
  assert.equal(
    statSync(join(tmp, "volume/credentials.json")).mode & 0o777,
    0o600,
  );
  await api("rate", { w, rating: 1 });
  await api("save", { edition: "2.0" });
  await api("restore", backup);
  assert.deepEqual(await api("backup"), backup);
  child.kill();
  await once(child, "exit");
  const { DatabaseSync } = await import("node:sqlite");
  const old = new DatabaseSync(join(tmp, "volume/reader.sqlite"));
  old.exec(
    "ALTER TABLE readings DROP COLUMN kind;ALTER TABLE readings DROP COLUMN characters;DROP TRIGGER reading_insert;DROP TRIGGER reading_delete;DROP TABLE reading_search;DROP INDEX reading_status;DROP INDEX reading_recency;PRAGMA user_version=1",
  );
  old.close();
  await start();
  assert.deepEqual(await api("backup"), backup);
  const again = await api("read", { id });
  assert.equal(again.position, position);
  assert.equal(again.status, "Read");
  assert.equal((await api("word", { w })).level, 4);
});
test("recordings are found by reading, speaker and pinyin", async () => {
  const folder = join(tmp, "volume/recordings");
  mkdirSync(folder, { recursive: true });
  const put = (file) => writeFileSync(join(folder, file), file);
  const speech = async (body) => {
    const res = await fetch(url + "/api/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return (await res.json()).error;
    assert.equal(res.headers.get("content-type"), "audio/mp4");
    return res.text();
  };
  const grow = wordFile("长", "zhǎng"),
    long = wordFile("长", "cháng"),
    friend = wordFile("朋友", "péng you"),
    line = sentenceFile("one", "妈妈", "真的。");
  assert.notEqual(grow, long);
  [grow, long, friend, line].forEach(put);
  assert.equal(await speech({ text: "长", py: "zhǎng" }), grow);
  assert.equal(await speech({ text: "长", py: "cháng" }), long);
  // Another reading of 长 is never played in place of the one asked for.
  assert.equal(await speech({ text: "长", py: "zhàng" }), "No recording");
  assert.equal(await speech({ text: "长" }), "No recording");
  // 朋友 has one reading, so it does not matter how its pinyin is written.
  assert.equal(await speech({ text: "朋友", py: "péngyǒu" }), friend);
  assert.equal(
    await speech({ id: "one", speaker: "妈妈", text: "真的。" }),
    line,
  );
  assert.equal(await speech({ id: "two", text: "真的。" }), "No recording");
  assert.equal(await speech({ text: ["长"] }), "Invalid request");
  assert.equal(wordFile("战略", "zhàn lu:è"), wordFile("战略", "zhànlüè"));
});
test("missing packs of recordings are downloaded once and checked", async () => {
  const folder = join(tmp, "pack");
  mkdirSync(folder);
  writeFileSync(join(folder, "a.m4a"), "sound");
  spawnSync("tar", ["-cf", join(folder, "one.tar"), "-C", folder, "a.m4a"]);
  const bytes = readFileSync(join(folder, "one.tar"));
  let requests = 0;
  const files = http.createServer((req, res) => {
    requests++;
    res.end(req.url === "/packs/one.tar" ? bytes : "damaged");
  });
  process.env.RECORDINGS_URL = `http://127.0.0.1:${await port(files)}/packs`;
  const sum = createHash("sha256").update(bytes).digest("hex");
  const saved = packs.splice(0);
  try {
    packs.push({ file: "one.tar", size: bytes.length, sha256: sum });
    await downloadRecordings();
    await downloadRecordings();
    assert.equal(requests, 1);
    assert.equal(String(recording("a.m4a")), "sound");
    packs.push({ file: "two.tar", size: 7, sha256: sum });
    await assert.rejects(downloadRecordings(), /differs/);
    assert.deepEqual(readdirSync(recordingsDir).sort(), [
      "a.m4a",
      "one.tar.txt",
    ]);
  } finally {
    packs.splice(0, packs.length, ...saved);
    delete process.env.RECORDINGS_URL;
    files.close();
  }
});
test("words in titles are recorded", () => {
  const files = new Set(allJobs().map((job) => job.file));
  for (const { title, titleWords = [] } of library)
    for (const [w, py] of titleWords)
      assert.ok(
        files.has(wordFile(w, py)),
        `Missing recording job for ${w} (${py}) in ${title}`,
      );
});

test("words to record are spelled so that only one reading is possible", () => {
  assert.equal(spelling("长", "zhǎng"), "掌");
  assert.equal(spelling("长", "cháng"), "常");
  assert.equal(spelling("书", "shū"), "书");
  assert.equal(spelling("上", "shang"), "上");
  assert.equal(spelling("上", "shàng"), "尚");
  // Cut from the end of a word, because no other character sounds like it.
  assert.equal(spelling("得", "děi"), "非得");
  assert.equal(spelling("行家", "háng jiā"), "航家");
  assert.equal(spelling("学习", "xué xí"), "学习");
  assert.equal(spelling("播种", "bō zhòng"), "播众");
  assert.equal(spelling("朋友", "péng you"), "朋友");
  assert.equal(spokenText("放进去了 😂[捂脸]"), "放进去了");
  assert.equal(spokenText("（笑）你好。", "小月"), "你好。");
  assert.equal(spokenText("她来了（没带伞）。"), "她来了（没带伞）。");
  assert.equal(spokenText("输了240906。"), "输了二四零九零六。");
  assert.equal(spokenText("2012年6月"), "2012年6月");
  const cast = castVoices(["妈妈", "我", "爸爸"]);
  assert.equal(new Set(cast.values()).size, 3);
  const dialogue = castVoices(["乙", "甲"]);
  assert.equal(dialogue.get("甲"), "Vivian");
  assert.equal(dialogue.get("乙"), "Dylan");
  assert.throws(() => castVoices(["新来的人"]), /Set a voice for 新来的人/);
  const [first, second] = sentenceJobs([
    {
      id: "x",
      paragraphs: [
        [
          { zh: "你好。", words: [["你好", "nǐ hǎo"]] },
          { zh: "你好。", speaker: "爸爸", words: [["你好", "nǐ hǎo"]] },
        ],
      ],
    },
  ]);
  assert.equal(first.voice, "Vivian");
  assert.notEqual(first.file, second.file);
});
test("every recording gets a length from its syllables", () => {
  const words = [["爸爸", "bà ba"], ["来", "lái"], ["了", "le"]];
  // Two full syllables, two neutral ones and a longer end.
  assert.deepEqual(phraseTimes("爸爸来了！", words), [0.82]);
  assert.deepEqual(phraseTimes("爸爸，来了！", words), [0.485, 0.485]);
  // Stage directions and stickers are not spoken.
  assert.deepEqual(
    phraseTimes("（笑）来了[捂脸]", [["笑", "xiào"], ...words.slice(1), ["捂脸", "wǔ liǎn"]], "小月"),
    [0.485],
  );
  // 儿 colours the syllable before it and takes no time of its own.
  assert.equal(wordTime("yì diǎn r"), wordTime("yì diǎn"));
  assert.ok(wordTime("bà ba") < wordTime("bà bà"));
});
test("a backup from before the recordings can be restored", async () => {
  const backup = await api("backup"),
    old = structuredClone(backup);
  old.settings.push(
    { k: "engine", v: '"Azure"' },
    { k: "region", v: '"eastus"' },
    { k: "voices", v: '{"Device":"x"}' },
  );
  await api("restore", old);
  assert.deepEqual(await api("backup"), backup);
});
test("cancel a running batch without committing a late provider response", async () => {
  await api("save", { edition: "2.0" });
  const batch = await api("generate", {
    level: 1,
    length: 3,
    topic: "delayed-fixture",
    quantity: 3,
  });
  await api("cancel", { batch });
  await delay(400);
  const items = (await api("jobs")).filter((j) => j.batch === batch);
  assert.equal(items.length, 3);
  assert.ok(items.every((j) => j.status === "Cancelled"));
  const b = await api("backup");
  assert.ok(items.every((j) => !b.readings.some((r) => r.id === j.id)));
});
test("indexed phrase search, short Hanzi search, invalid restore rolls back", async () => {
  for (const q of ["借来的", "borrowed bicycle", "车"])
    assert.ok(
      (await api("library", { level: 3, q, status: "" })).rows.some(
        (x) => x.id === "starter-3",
      ),
    );
  const previous = await api("backup"),
    bad = structuredClone(previous);
  bad.readings.at(-1).body = "[[]]";
  await assert.rejects(api("restore", bad));
  assert.deepEqual(await api("backup"), previous);
});
test("a model stays with its provider", async () => {
  await api("save", { provider: "Ollama", model: "qwen", voice: "device-id" });
  let p = await api("save", { provider: "Claude" });
  assert.equal(p.model, "");
  await api("save", { model: "claude-model" });
  p = await api("save", { provider: "Ollama" });
  assert.equal(p.model, "qwen");
  p = await api("save", { provider: "Claude" });
  assert.equal(p.model, "claude-model");
  p = await api("save", { provider: "Ollama", model: "chosen" });
  assert.equal(p.model, "chosen");
  const backup = await api("backup");
  await api("restore", backup);
  assert.deepEqual(await api("backup"), backup);
});
test("library readings use stored pinyin, speakers and notes", async () => {
  const file = JSON.parse(
    readFileSync("data/library/chat-mom-have-you-eaten.json"),
  );
  const r = await api("read", { id: file.id });
  const sentences = r.body.flat();
  assert.equal(sentences[0].speaker, "妈妈");
  assert.deepEqual(r.notes, file.notes);
  assert.deepEqual(
    sentences.map((s) => s.tokens.filter((t) => t.word).map((t) => [t.w, t.py])),
    file.paragraphs.flat().map((s) => s.words.map(([w, py]) => [w, py])),
  );
  assert.throws(() => align("我还钱。", [["我", "wǒ"]]));
  assert.equal(r.titleSentence.id, file.id + ".title.1");
  assert.equal(r.titleSentence.zh, file.title);
  assert.equal(r.titleSentence.en, file.english);
  assert.deepEqual(
    r.titleSentence.tokens.filter((t) => t.word).map((t) => [t.w, t.py]),
    file.titleWords.map(([w, py]) => [w, py]),
  );
  assert.ok(!sentences.some((s) => s.id === r.titleSentence.id));
});
test("digits in a title are not a word", async () => {
  const { titleSentence } = await api("read", { id: "hsk2-a6920cd6" });
  assert.deepEqual(
    titleSentence.tokens.filter((t) => t.word).map((t) => t.w),
    ["五", "车"],
  );
  assert.equal(titleSentence.tokens.map((t) => t.w).join(""), "五车10F");
});
test("the library separates prose, dialogues and songs", async () => {
  const list = (kind, more = {}) =>
    api("library", { kind, level: 0, q: "", status: "", ...more });
  const has = async (kind, q, id) =>
    (await list(kind, { q })).rows.some((r) => r.id === id);
  assert.ok(await has("Reading", "library cat", "story-library-cat"));
  assert.ok(!(await has("Dialogues", "library cat", "story-library-cat")));
  assert.ok(await has("Dialogues", "Have you eaten", "chat-mom-have-you-eaten"));
  const songs = await list("Songs");
  assert.equal(songs.rows.length, 4);
  assert.ok(songs.rows[0].characters > 100);
  // Every tab reports all counts, so a match elsewhere is visible.
  const { counts, rows } = await list("Songs", { q: "library cat" });
  assert.equal(rows.length, 0);
  assert.deepEqual(counts, { Reading: 1 });
  await assert.rejects(list("Poems"));
});
test("words from Anki become known after confirmation", async () => {
  const text = [
    "#separator:tab",
    "#html:true",
    "#notetype column:1",
    "#tags column:6",
    // The third column holds dictionary words too, but fewer of them.
    'HSK\t<b>踢</b>\t\ttī\t"kick ""a"" ball\n<div>他\t踢球</div>"\t',
    "HSK\t司机\t死记\tsījī\tdriver\t",
    "HSK\t弟弟&nbsp;\t是\tdìdi\tyounger brother\ttag",
    "HSK\t踢足球\t\ttī zúqiú\tplay football\t",
    "Basic\tto smell\t闻\t\t\t",
  ].join("\r\n");
  await api("known", { w: "弟弟", known: true });
  const plan = await api("importAnki", { text });
  assert.deepEqual(
    [plan.added, plan.already, plan.missing],
    [3, 1, 1],
  );
  assert.equal(Object.values(plan.levels).reduce((a, b) => a + b), 3);
  assert.equal((await api("word", { w: "踢" })).familiarity, undefined);
  await api("importAnki", { text, apply: true });
  for (const w of ["踢", "司机", "弟弟", "闻"])
    assert.equal((await api("word", { w })).familiarity, "Known", w);
  assert.equal((await api("word", { w: "是" })).known, undefined);
  assert.equal((await api("importAnki", { text })).added, 0);
  for (const bad of ["", "hello\tworld", "PK\u0003\u0004\r\u0000", undefined])
    await assert.rejects(api("importAnki", { text: bad }));
});
test("saved words are exported as Anki cards and kept in backups", async () => {
  const entry = {
    w: "闻",
    py: "wén",
    en: 'to smell <"a & b">',
    zh: "可是闻起来很香。",
    translation: "But it\tsmells good.",
  };
  await api("saveWord", { ...entry, en: "old" });
  await api("unsaveWord", { w: entry.w });
  await api("saveWord", entry);
  await api("saveWord", { ...entry, en: "from another tab" });
  await api("saveWord", { w: "踢", py: "tī", en: "to kick", zh: "", translation: "" });
  assert.equal((await api("word", { w: "闻" })).saved, true);
  const { text } = await api("exportAnki");
  assert.equal(
    text,
    "#separator:tab\n#html:true\n#notetype:Basic\n#tags:luludu\n" +
      "闻\twén<br>to smell &lt;&quot;a &amp; b&quot;&gt;<br>可是闻起来很香。<br>But it smells good.\n" +
      "踢\ttī<br>to kick\n",
  );
  const backup = await api("backup");
  await api("unsaveWord", { w: "踢" });
  assert.equal((await api("word", { w: "踢" })).saved, false);
  await api("clearSaved");
  await api("restore", backup);
  assert.equal((await api("exportAnki")).text, text);
  const older = structuredClone(backup);
  const twice = structuredClone(backup);
  twice.saved.push({ ...twice.saved[0], zh: "" });
  await assert.rejects(api("restore", twice));
  assert.equal((await api("exportAnki")).text, text);
  delete older.saved;
  await api("restore", older);
  assert.deepEqual((await api("backup")).saved, []);
  await assert.rejects(api("saveWord", { w: "闻" }));
});
test("a backup made before readings had a kind can be restored", async () => {
  const now = await api("backup");
  const older = structuredClone(now);
  for (const r of older.readings) {
    delete r.kind;
    delete r.characters;
  }
  await api("restore", older);
  assert.deepEqual(await api("backup"), now);
});
test("a restored reading without a title still opens", async () => {
  const backup = await api("backup");
  const changed = structuredClone(backup);
  const row = changed.readings.find((r) => r.title === article.title);
  row.title = null;
  await api("restore", changed);
  const { body, titleSentence } = await api("read", { id: row.id });
  assert.ok(body.length);
  assert.deepEqual(titleSentence.tokens, []);
  await api("restore", backup);
});
test("a corrected library file replaces the text and keeps the learner's place", async () => {
  const path = join(tmp, "app/data/library/chat-mom-have-you-eaten.json");
  const file = JSON.parse(readFileSync(path));
  const position = file.id + ".3";
  await api("status", { id: file.id, status: "Read" });
  await api("position", { id: file.id, position });
  file.paragraphs[0][0].en = "Corrected zebra translation";
  file.title = "你吃饭了吗";
  file.titleWords.unshift(["你", "nǐ", "you"]);
  delete file.titlePhrases;
  child.kill();
  await once(child, "exit");
  writeFileSync(path, JSON.stringify(file));
  await start();
  const { rows } = await api("library", { level: 0, q: "zebra", status: "" });
  assert.deepEqual(
    rows.map((r) => [r.id, r.status, r.position]),
    [[file.id, "Read", position]],
  );
  const { title, titleSentence } = await api("read", { id: file.id });
  assert.equal(title, file.title);
  assert.equal(titleSentence.zh, file.title);
  assert.deepEqual(
    titleSentence.tokens.filter((t) => t.word).map((t) => [t.w, t.py]),
    file.titleWords.map(([w, py]) => [w, py]),
  );
});
test("the usual meaning of a word comes first", async () => {
  const first = async (w) => {
    const { rows } = await api("vocab", { q: w, level: 0, state: "", page: 0 });
    const { form } = rows.find((x) => x.w === w);
    assert.deepEqual((await api("word", { w })).forms[0], form);
    return form[0];
  };
  assert.equal(await first("比"), "bǐ");
  assert.equal(await first("上"), "shàng");
  assert.equal(await first("鸟"), "niǎo");
  // The library uses these entries, although others have more senses.
  assert.equal(await first("没"), "méi");
  assert.equal(await first("东西"), "dōng xi");
});
test("a reading marked read or unread opens at the start", async () => {
  const id = "starter-3";
  for (const [status, place] of [
    ["Read", "starter-3.1"],
    ["In progress", "starter-3.2"],
    ["Unread", "starter-3.1"],
  ]) {
    await api("position", { id, position: "starter-3.2" });
    await api("status", { id, status });
    assert.equal((await api("read", { id })).position, place, status);
  }
});
test("restoring an older backup keeps newer library readings", async () => {
  const backup = await api("backup");
  const older = structuredClone(backup);
  older.readings = older.readings.filter((r) => r.id !== "starter-3");
  await api("restore", older);
  assert.equal((await api("read", { id: "starter-3" })).status, "In progress");
  assert.equal(
    (await api("backup")).readings.length,
    backup.readings.length,
  );
});

test("a restore that fails late changes nothing", async () => {
  await api("known", { w: "老师", known: false });
  const older = await api("backup");
  older.readings = older.readings.filter((r) => r.id !== "starter-3");
  await api("known", { w: "老师", known: true });
  const now = await api("backup");
  const db = new DatabaseSync(join(tmp, "volume", "reader.sqlite"));
  // The missing library reading is added last.
  db.exec(
    "create trigger fail before insert on readings when new.id='starter-3' begin select raise(abort,'fail'); end",
  );
  try {
    await assert.rejects(api("restore", older));
    assert.deepEqual(await api("backup"), now);
  } finally {
    db.exec("drop trigger fail");
    db.close();
  }
});
test("a backup with a broken Anki list is refused", async () => {
  const now = await api("backup");
  for (const saved of [null, [{ w: null, py: "a", en: "a", zh: "a", translation: "" }]])
    await assert.rejects(api("restore", { ...structuredClone(now), saved }));
  assert.deepEqual(await api("backup"), now);
  await api("exportAnki");
});
test("Anki deck and note type names are not imported as words", async () => {
  const deck = "#separator:tab\n#deck column:1\n中文\t学生\tstudent\n中文\t老师\tteacher";
  const type = "#separator:tab\n#notetype column:1\n词汇\t学生\tstudent\n词汇\t老师\tteacher";
  for (const text of [deck, type]) {
    const plan = await api("importAnki", { text });
    assert.equal(plan.added + plan.already, 2);
  }
  const mixed = "#notetype column:1\nBasic\t司机\tdriver\nOther\tnihao\thello\nOther\tdajia\tall";
  assert.equal((await api("importAnki", { text: mixed })).skipped, 2);
});
test("only a literal true changes what is known", async () => {
  const before = await api("backup");
  await assert.rejects(api("importAnki", { text: "跳舞\tdance", apply: "false" }));
  await assert.rejects(api("known", { w: "跳舞" }));
  await assert.rejects(api("known", { w: "", known: true }));
  await assert.rejects(api("charKnow", { c: "跳", known: "false" }));
  assert.deepEqual(await api("backup"), before);
});
test("a late place from another device does not move a finished reading", async () => {
  const id = "starter-3";
  const { body } = await api("read", { id });
  await api("status", { id, status: "Unread" });
  await api("position", { id, position: body.flat()[1].id, status: "In progress" });
  assert.equal((await api("read", { id })).position, body.flat()[0].id);
  await api("position", { id, position: body.flat()[1].id, status: "In progress" });
  assert.equal((await api("read", { id })).position, body.flat()[1].id);
  // A device that opened the reading before it was reset keeps out.
  const { opened } = await api("read", { id });
  await new Promise((done) => setTimeout(done, 5));
  await api("status", { id, status: "Unread" });
  const now = await api("read", { id });
  const place = (at, more) =>
    api("position", { id, position: body.flat()[at].id, status: "In progress", ...more });
  const ids = body.flat().map((s) => s.id);
  const at = async () => ids.indexOf((await api("read", { id })).position);
  await place(1, { opened });
  assert.equal(await at(), 0);
  // Places from one tab count in the order they were sent.
  await place(2, { opened: now.opened, tab: "a", turn: 2 });
  await place(1, { opened: now.opened, tab: "a", turn: 1 });
  assert.equal(await at(), 2);
  // Also when another tab has saved a place in between.
  await place(1, { opened: now.opened, tab: "b", turn: 1 });
  await place(2, { opened: now.opened, tab: "a", turn: 1 });
  assert.equal(await at(), 1);
  // Restored data is not changed by a reading opened before.
  const kept = await api("backup");
  await new Promise((done) => setTimeout(done, 5));
  await api("restore", kept);
  await place(0, { opened: now.opened, tab: "a", turn: 3 });
  assert.equal(await at(), 1);
});
test("a job whose reading was replaced by a backup is not listed", async () => {
  const db = new DatabaseSync(join(tmp, "volume", "reader.sqlite"));
  db.exec("insert into jobs values('gone','last','{}','Saved','')");
  try {
    assert.ok((await api("jobs")).every((j) => j.id !== "gone"));
  } finally {
    db.exec("delete from jobs where id='gone'");
    db.close();
  }
});
test("an Ollama address without http is explained", async () => {
  for (const ollama of ["127.0.0.1:11434", "http://127.0.0.1:11434/api"])
    await assert.rejects(api("save", { ollama }), /Enter an address like/);
});
test("repairing an older pack keeps the corrections of a newer one", async () => {
  const folder = join(tmp, "repair");
  mkdirSync(folder);
  const make = (name, sound) => {
    writeFileSync(join(folder, "same.m4a"), sound);
    spawnSync("tar", ["-cf", join(folder, name), "-C", folder, "same.m4a"]);
    const bytes = readFileSync(join(folder, name));
    return {
      file: name,
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  };
  const files = http.createServer((req, res) =>
    res.end(readFileSync(join(folder, req.url.slice(1)))),
  );
  const made = [make("old.tar", "first"), make("new.tar", "corrected")];
  process.env.RECORDINGS_URL = `http://127.0.0.1:${await port(files)}`;
  const saved = packs.splice(0, packs.length, ...made);
  try {
    await downloadRecordings();
    rmSync(join(recordingsDir, "old.tar.txt"));
    await downloadRecordings();
    assert.equal(String(recording("same.m4a")), "corrected");
  } finally {
    packs.splice(0, packs.length, ...saved);
    delete process.env.RECORDINGS_URL;
    files.close();
  }
});
test("还给 is only huán when something is returned", () => {
  const py = (s) => tokenize(s).find((t) => t.w.startsWith("还")).py.slice(0, 4);
  assert.equal(py("他还给我写了一封信。"), "hái");
  assert.equal(py("妈妈还给他买了一件衣服。"), "hái");
  assert.equal(py("请把书还给我。"), "huán");
  assert.equal(py("我明天还给你。"), "huán");
  assert.equal(py("请尽快还给他们。"), "huán");
  assert.equal(py("他还给我们写了一封信。"), "hái");
});
