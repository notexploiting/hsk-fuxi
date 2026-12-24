import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  cpSync,
  symlinkSync,
  statSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import http from "node:http";

const tmp = mkdtempSync(join(tmpdir(), "fuxi-tests-"));
process.env.DATA_DIR = join(tmp, "unit");
const { editions, membership, dictionary, tokenize, fold, align, prepare } =
  await import("../core.js");
const adapters = await import("../providers.js");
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
    env: { ...process.env, DATA_DIR: join(tmp, "volume"), PORT: String(n) },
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
    "server.js",
    "data",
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
test("exposure, independent characters, FSRS, edition switch, backup restore and upgrade persistence", async () => {
  const w = "学生",
    id = "starter-3",
    r = await api("read", { id }),
    position = r.body[0][1].id;
  await api("position", { id, position });
  await api("word", { w, context: "学生来了。", exposure: true });
  assert.equal((await api("word", { w })).state, "New");
  for (const c of w) await api("charKnow", { c, known: true });
  assert.equal((await api("word", { w })).known, 0);
  await api("rate", { w, rating: 3 });
  await api("known", { w, known: true });
  await api("known", { w, known: false });
  assert.equal((await api("word", { w })).state, "Learning");
  await api("status", { id, status: "Read" });
  await api("save", { edition: "fixture", level: 4 });
  assert.equal((await api("word", { w })).level, 4);
  await api("key", { provider: "Azure", key: "NEVER-IN-EXPORT" });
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
test("Azure discovery, SSML escaping, voice and speed specific caching", async () => {
  const original = global.fetch;
  let requests = 0;
  try {
    adapters.saveKey("Azure", "fixture");
    const p = { region: "eastus", voice: "zh-CN-XiaoxiaoNeural", speed: 1 };
    global.fetch = async (url, opts) => {
      requests++;
      assert.equal(opts.headers["Ocp-Apim-Subscription-Key"], "fixture");
      if (url.endsWith("/list"))
        return Response.json([
          { ShortName: p.voice, Locale: "zh-CN" },
          { ShortName: "English", Locale: "en-US" },
        ]);
      assert.ok(opts.body.includes("你 &amp; 我"));
      assert.ok(opts.body.includes(p.voice));
      return new Response("fixture-mp3");
    };
    assert.equal((await adapters.azure(p))[0].name, p.voice);
    assert.equal(
      (await adapters.azure(p, "你 & 我")).toString(),
      "fixture-mp3",
    );
    await adapters.azure(p, "你 & 我");
    assert.equal(requests, 2);
    p.speed = 0.75;
    await adapters.azure(p, "你 & 我");
    p.voice = "zh-CN-YunxiNeural";
    await adapters.azure(p, "你 & 我");
    assert.equal(requests, 4);
  } finally {
    global.fetch = original;
  }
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
test("a model stays with its provider and a voice with its engine", async () => {
  await api("save", { provider: "Ollama", model: "qwen", voice: "device-id" });
  let p = await api("save", { provider: "Claude" });
  assert.equal(p.model, "");
  await api("save", { model: "claude-model" });
  p = await api("save", { provider: "Ollama" });
  assert.equal(p.model, "qwen");
  p = await api("save", { provider: "Claude" });
  assert.equal(p.model, "claude-model");
  p = await api("save", { engine: "Azure" });
  assert.equal(p.voice, "");
  await api("save", { voice: "zh-CN-XiaoxiaoNeural" });
  p = await api("save", { engine: "Device" });
  assert.equal(p.voice, "device-id");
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
  await api("saveWord", entry);
  await api("saveWord", { w: "踢", py: "tī", en: "to kick", zh: "", translation: "" });
  assert.equal((await api("word", { w: "闻" })).saved, true);
  const { text } = await api("exportAnki");
  assert.equal(
    text,
    "#separator:tab\n#html:true\n#notetype:Basic\n#tags:fuxi\n" +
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
test("a corrected library file replaces the text and keeps the learner's place", async () => {
  const path = join(tmp, "app/data/library/chat-mom-have-you-eaten.json");
  const file = JSON.parse(readFileSync(path));
  const position = file.id + ".3";
  await api("position", { id: file.id, position });
  await api("status", { id: file.id, status: "Read" });
  file.paragraphs[0][0].en = "Corrected zebra translation";
  child.kill();
  await once(child, "exit");
  writeFileSync(path, JSON.stringify(file));
  await start();
  const { rows } = await api("library", { level: 0, q: "zebra", status: "" });
  assert.deepEqual(
    rows.map((r) => [r.id, r.status, r.position]),
    [[file.id, "Read", position]],
  );
});
