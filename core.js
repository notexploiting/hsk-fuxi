import { DatabaseSync } from "node:sqlite";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fsrs, createEmptyCard } from "ts-fsrs";
import {
  read,
  dictionary,
  editions,
  library,
  membership,
  fold,
  prepare,
} from "./language.js";
export * from "./language.js";

export const dir = process.env.DATA_DIR || "var";
export const defaults = {
  level: 1,
  edition: "2.0",
  immersion: "English",
  pinyin: "Unfamiliar",
  translation: "On demand",
  // Page looks like a printed article. Study shows one sentence at a time.
  view: "Page",
  theme: "Light",
  textSize: "Medium",
  provider: "Ollama",
  model: "",
  ollama: "http://host.docker.internal:11434",
  engine: "Device",
  voice: "",
  speed: 1,
  region: "",
  // The last model used with each provider and voice used with each engine.
  models: {},
  voices: {},
};
const scheduler = fsrs();

// Preparing a reading is slow, so each person's database reuses the result.
const libraryBodies = new Map();
function libraryBody(x) {
  if (!libraryBodies.has(x.id))
    libraryBodies.set(
      x.id,
      JSON.stringify(
        prepare(x.id, x.paragraphs, membership(editions["2.0"]), x.level).body,
      ),
    );
  return libraryBodies.get(x.id);
}

// Each person has a complete database of their own, so no query can reach
// another person's data. The owner keeps the original file name.
mkdirSync(join(dir, "users"), { recursive: true, mode: 0o700 });
const fileOf = (id) =>
  id === "owner"
    ? join(dir, "reader.sqlite")
    : join(dir, "users", id + ".sqlite");
export const stores = new Map();
export function storeOf(id) {
  if (!stores.has(id)) stores.set(id, openStore(fileOf(id)));
  return stores.get(id);
}
export function deleteStore(id) {
  if (id === "owner") throw Error("Invalid request");
  stores.get(id)?.close();
  stores.delete(id);
  for (const end of ["", "-journal", "-wal", "-shm"])
    rmSync(fileOf(id) + end, { force: true });
}

function openStore(file) {
  const db = new DatabaseSync(file);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function tx(fn) {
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
    throw Error(
      "Database requires a newer release. Restore a matching backup.",
    );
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
  function addReading(id, title, en, level, ed, paras) {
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
  // Library files can be corrected after installation. Replace a changed reading
  // and keep the learner's status and place. Delete and insert so that the search
  // index triggers run.
  for (const x of library) {
    const old = one("select * from readings where id=?", x.id);
    if (old) {
      if (
        old.body === libraryBody(x) &&
        old.title === x.title &&
        old.en === x.english &&
        old.level === x.level
      )
        continue;
    }
    tx(() => {
      run("delete from readings where id=?", x.id);
      addReading(x.id, x.title, x.english, x.level, "2.0", x.paragraphs);
      if (!old) return;
      const body = JSON.parse(
        one("select body from readings where id=?", x.id).body,
      ).flat();
      run(
        "update readings set status=?,updated=?,position=? where id=?",
        old.status,
        old.updated,
        body.some((s) => s.id === old.position) ? old.position : body[0].id,
        x.id,
      );
    });
  }
  const prefs = () => ({
    ...defaults,
    ...Object.fromEntries(
      all("select * from settings").map((r) => [r.k, JSON.parse(r.v)]),
    ),
  });
  function expose(w, context) {
    run(
      "insert into learning(w,encounters,seen,context) values(?,1,?,?) on conflict(w) do update set encounters=encounters+1,seen=excluded.seen,context=case when excluded.context='' then learning.context else excluded.context end",
      w,
      new Date().toISOString(),
      context,
    );
  }
  function rate(w, rating) {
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

  // Jobs still marked as running were stopped with the last process.
  run(
    "update jobs set status='Failed',error='Interrupted before completion' where status in ('Queued','Generating')",
  );
  return {
    all,
    one,
    run,
    tx,
    addReading,
    prefs,
    expose,
    rate,
    close: () => db.close(),
  };
}
