import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pinyin } from "pinyin-pro";
import { fsrs, createEmptyCard } from "ts-fsrs";

const data = new URL("./data/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, data)));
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
          ? /^还[给书车钱债]/.test(sentence.slice(at))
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
export function prepare(id, paras, levels, level) {
  let n = 0,
    total = 0,
    inside = 0;
  const body = paras.map((p) =>
    p.map(([zh, en]) => {
      const tokens = tokenize(zh);
      for (const t of tokens.filter((t) => t.word)) {
        total++;
        if (levels.get(t.w) <= level) inside++;
      }
      return { id: id + "." + ++n, zh, en, tokens };
    }),
  );
  return { body, total, inside };
}
export const dir = process.env.DATA_DIR || "var";
mkdirSync(dir, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(join(dir, "reader.sqlite"));
export const all = (sql, ...args) => db.prepare(sql).all(...args);
export const one = (sql, ...args) => db.prepare(sql).get(...args);
export const run = (sql, ...args) => db.prepare(sql).run(...args);
export function tx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
if (one("pragma user_version").user_version > 3)
  throw Error("Database requires a newer release. Restore a matching backup.");
if (!one("pragma user_version").user_version)
  tx(() => {
    db.exec(`CREATE TABLE settings(k TEXT PRIMARY KEY,v TEXT NOT NULL);
CREATE TABLE readings(id TEXT PRIMARY KEY,title TEXT,en TEXT,level INTEGER,edition TEXT,body TEXT,search TEXT,inside INTEGER,total INTEGER,status TEXT DEFAULT 'Unread',position TEXT,updated INTEGER DEFAULT 0);
CREATE INDEX read_filter ON readings(level,status,updated DESC);
CREATE TABLE words(w TEXT PRIMARY KEY,search TEXT);
CREATE TABLE members(edition TEXT,w TEXT,level INTEGER,PRIMARY KEY(edition,w));
CREATE INDEX list ON members(edition,level,w);
CREATE TABLE learning(w TEXT PRIMARY KEY,encounters INTEGER DEFAULT 0,seen TEXT,context TEXT DEFAULT '',card TEXT,state TEXT DEFAULT 'New',due TEXT,known INTEGER DEFAULT 0);
CREATE INDEX queue ON learning(due);
CREATE TABLE history(id INTEGER PRIMARY KEY,w TEXT,rating INTEGER,time TEXT,log TEXT);
CREATE TABLE characters(c TEXT PRIMARY KEY,known INTEGER);
CREATE TABLE jobs(id TEXT PRIMARY KEY,batch TEXT,request TEXT,status TEXT,error TEXT);
PRAGMA user_version=1`);
    for (const [w, forms] of Object.entries(dictionary))
      run(
        "insert into words values(?,?)",
        w,
        fold(w + forms.map(([p, g]) => "|" + p + "|" + g.join("|")).join("")),
      );
  });
if (one("pragma user_version").user_version === 1)
  tx(() =>
    db.exec(
      "CREATE INDEX reading_recency ON readings(updated DESC,level,id); PRAGMA user_version=2",
    ),
  );
if (one("pragma user_version").user_version === 2)
  tx(() =>
    db.exec(`
 CREATE VIRTUAL TABLE reading_search USING fts5(search, content='readings', content_rowid='rowid', tokenize='trigram');
 INSERT INTO reading_search(reading_search) VALUES('rebuild');
 CREATE TRIGGER reading_insert AFTER INSERT ON readings BEGIN
 INSERT INTO reading_search(rowid,search) VALUES(new.rowid,new.search); END;
 CREATE TRIGGER reading_delete AFTER DELETE ON readings BEGIN
 INSERT INTO reading_search(reading_search,rowid,search) VALUES('delete',old.rowid,old.search); END;
 CREATE INDEX reading_status ON readings(status,updated DESC);
 PRAGMA user_version=3`),
  );
for (const [ed, rows] of Object.entries(editions))
  if (!one("select 1 from members where edition=?", ed))
    tx(() => {
      for (const [w, l] of membership(rows))
        run("insert into members values(?,?,?)", ed, w, l);
    });
export function addReading(id, title, en, level, ed, paras) {
  const { body, total, inside } = prepare(
    id,
    paras,
    membership(editions[ed]),
    level,
  );
  run(
    "insert into readings(id,title,en,level,edition,body,search,inside,total,position) values(?,?,?,?,?,?,?,?,?,?)",
    id,
    title,
    en,
    level,
    ed,
    JSON.stringify(body),
    [title, en, ...body.flat().map((s) => s.zh + " " + s.en)].join(" "),
    inside,
    total,
    body[0][0].id,
  );
}
read("readings.json").forEach(([title, en, p], i) => {
  const id = "starter-" + (i + 1);
  if (!one("select id from readings where id=?", id))
    addReading(id, title, en, i + 1, "2.0", p);
});
export const defaults = {
  level: 1,
  edition: "2.0",
  immersion: "English",
  pinyin: "Unfamiliar",
  translation: "On demand",
  provider: "Ollama",
  model: "",
  ollama: "http://host.docker.internal:11434",
  engine: "Device",
  voice: "",
  speed: 1,
  region: "",
};
export const prefs = () => ({
  ...defaults,
  ...Object.fromEntries(
    all("select * from settings").map((r) => [r.k, JSON.parse(r.v)]),
  ),
});
export function expose(w, context) {
  run(
    "insert into learning(w,encounters,seen,context) values(?,1,?,?) on conflict(w) do update set encounters=encounters+1,seen=excluded.seen,context=case when excluded.context='' then learning.context else excluded.context end",
    w,
    new Date().toISOString(),
    context,
  );
}
const scheduler = fsrs();
export function rate(w, rating) {
  if (![1, 2, 3, 4].includes(rating)) throw Error("Invalid rating");
  tx(() => {
    run("insert or ignore into learning(w) values(?)", w);
    const prev = one("select card from learning where w=?", w).card,
      now = new Date();
    const { card, log } = scheduler.next(
      prev ? JSON.parse(prev) : createEmptyCard(now),
      now,
      rating,
    );
    run(
      "update learning set card=?,state=?,due=?,known=0 where w=?",
      JSON.stringify(card),
      ["New", "Learning", "Review", "Relearning"][card.state],
      card.due.toISOString(),
      w,
    );
    run(
      "insert into history(w,rating,time,log) values(?,?,?,?)",
      w,
      rating,
      now.toISOString(),
      JSON.stringify(log),
    );
  });
}
