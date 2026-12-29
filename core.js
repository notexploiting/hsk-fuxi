import { DatabaseSync } from "node:sqlite";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fsrs, createEmptyCard } from "ts-fsrs";
import {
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
  // The device voice, for text that has no recording.
  voice: "",
  speed: 1,
  // The last model used with each provider.
  models: {},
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

// Songs are marked in the library file. In a dialogue most sentences have a speaker.
export const kinds = ["Reading", "Dialogues", "Songs"];
const songs = new Set(library.filter((x) => x.style === "song").map((x) => x.id));
function kindOf(id, body) {
  if (songs.has(id)) return "Songs";
  const sentences = body.flat();
  const spoken = sentences.filter((s) => s.speaker).length;
  return spoken * 2 >= sentences.length ? "Dialogues" : "Reading";
}
const countCharacters = (body) =>
  body.flat().reduce((n, s) => n + (s.zh.match(/\p{Script=Han}/gu) ?? []).length, 0);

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
  // The version stays 3 because older releases ignore these two columns.
  const columns = all("pragma table_info(readings)").map((x) => x.name);
  if (!columns.includes("kind"))
    tx(() =>
      db.exec(
        "ALTER TABLE readings ADD COLUMN kind TEXT; ALTER TABLE readings ADD COLUMN characters INTEGER",
      ),
    );
  // Words to export to Anki. Older releases ignore this table.
  db.exec(
    "CREATE TABLE IF NOT EXISTS saved(w TEXT PRIMARY KEY,py TEXT,en TEXT,zh TEXT,translation TEXT)",
  );
  // When each reading was last finished or reset. Older releases ignore this
  // table, and backups leave it out.
  db.exec("CREATE TABLE IF NOT EXISTS resets(id TEXT PRIMARY KEY,time INTEGER)");
  // Readings from an older release or an older backup have no kind yet.
  function fillKinds() {
    for (const { id, body } of all("select id,body from readings where kind is null")) {
      const paragraphs = JSON.parse(body);
      run(
        "update readings set kind=?,characters=? where id=?",
        kindOf(id, paragraphs),
        countCharacters(paragraphs),
        id,
      );
    }
  }
  tx(fillKinds);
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
      "insert into readings(id,title,en,level,edition,body,search,inside,total,position,kind,characters) values(?,?,?,?,?,?,?,?,?,?,?,?)",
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
      kindOf(id, body),
      countCharacters(body),
    );
  }
  // Library files can be corrected after installation. Replace a changed reading
  // and keep the learner's status and place. Delete and insert so that the search
  // index triggers run.
  function updateLibrary(write = tx) {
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
      write(() => {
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
  }
  updateLibrary();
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
    fillKinds,
    updateLibrary,
    prefs,
    expose,
    rate,
    close: () => db.close(),
  };
}
