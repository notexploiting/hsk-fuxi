import http from "node:http";
import { readFileSync } from "node:fs";
import {
  storeOf,
  stores,
  deleteStore,
  editions,
  dictionary,
  defaults,
  fold,
  formsOf,
  kinds,
  library,
  prepare,
} from "./core.js";
import {
  saveKey,
  batch,
  cancel,
  cancelAll,
  drain,
  provider,
} from "./providers.js";
import {
  keepRecordingsCurrent,
  plainPinyin,
  recording,
  sentenceFile,
  wordFile,
} from "./recordings.js";
import { wordsFromAnki, ankiFile } from "./anki.js";
import * as accounts from "./login.js";
const statuses = ["Unread", "In progress", "Read"];
const choices = {
  status: statuses,
  edition: Object.keys(editions),
  level: [1, 2, 3, 4, 5, 6],
  immersion: ["English", "1", "2", "3", "4", "5", "6", "中文"],
  translation: ["Hidden", "On demand", "Shown"],
  pinyin: ["All", "Unfamiliar", "Off"],
  view: ["Page", "Study"],
  theme: ["Light", "Paper", "Dark"],
  textSize: ["Small", "Medium", "Large", "Extra large"],
  provider: ["Ollama", "OpenAI", "Gemini", "Claude"],
};
// Only the owner chooses these. They decide where the server connects and what
// it costs. Everyone else uses the owner's choices.
const ownerSettings = ["provider", "model", "models", "ollama"];
// Backups from before the recordings have these. They are no longer used.
const retiredSettings = ["engine", "voices", "region"];
const ownerActions = [
  "key",
  "models",
  "users",
  "addUser",
  "changeUser",
  "removeUser",
];
const aiActions = ["generate", "retry"];
function check(ok, msg = "Invalid request") {
  if (!ok) throw Error(msg);
}
function setting({ run }, k, v) {
  check(Object.hasOwn(defaults, k));
  if (choices[k]) check(choices[k].includes(v));
  else if (k === "models")
    check(
      v &&
        typeof v === "object" &&
        Object.entries(v).every(
          ([name, value]) =>
            choices.provider.includes(name) &&
            typeof value === "string" &&
            value.length <= 500,
        ),
    );
  else if (k === "speed") check(typeof v === "number" && v >= 0.5 && v <= 2);
  else check(typeof v === "string" && v.length <= 500);
  if (k === "ollama") {
    const u = URL.parse(v);
    check(
      u &&
        !u.username &&
        !u.password &&
        !u.search &&
        !u.hash &&
        u.pathname === "/" &&
        ["http:", "https:"].includes(u.protocol),
      "Enter an address like http://192.168.1.5:11434",
    );
  }
  run("insert or replace into settings values(?,?)", k, JSON.stringify(v));
}
// A model ID belongs to one provider. When the provider changes, remember the
// old model and bring back the one last used.
function withMatchingModel(current, changes) {
  const next = changes.provider;
  if (next === undefined || next === current.provider) return changes;
  return {
    ...changes,
    models: { ...current.models, [current.provider]: current.model },
    model: changes.model ?? current.models[next] ?? "",
  };
}
// A sentence is found by its reading, speaker and text, and a word by its
// pinyin, so that 长 zhǎng and 长 cháng have different recordings.
function speech(b) {
  const text = (s) => typeof s === "string" && s.length <= 4000;
  if (b.id !== undefined) {
    check(text(b.id) && text(b.text) && (b.speaker === undefined || text(b.speaker)));
    return recording(sentenceFile(b.id, b.speaker, b.text));
  }
  check(text(b.text) && (b.py === undefined || text(b.py)));
  const readings = new Set(
    (Object.hasOwn(dictionary, b.text) ? dictionary[b.text] : []).map((f) =>
      plainPinyin(f[0]),
    ),
  );
  return (
    recording(wordFile(b.text, b.py ?? "")) ??
    (readings.size === 1 ? recording(wordFile(b.text, [...readings][0])) : null)
  );
}
const tables = [
  "readings",
  "learning",
  "history",
  "characters",
  "settings",
  "saved",
];
function saveWord({ run }, x, insert = "insert") {
  const values = [x.w, x.py, x.en, x.zh, x.translation];
  check(values.every((v) => typeof v === "string" && v.length <= 4000));
  check(x.w);
  run(insert + " into saved values(?,?,?,?,?)", ...values);
}
// The last place each open tab saved in a reading.
const turns = new Map();
// Settings a person may not change are skipped, so that a backup from another
// installation can still be restored.
function restore(store, user, data) {
  const { all, run, tx } = store;
  check(data?.version === 1);
  // Backups from before 0.9.0 have no saved words.
  if (data.saved === undefined) data.saved = [];
  tx(() => {
    for (const table of tables) {
      check(Array.isArray(data[table]));
      run("delete from " + table);
      const cols = all("pragma table_info(" + table + ")").map((x) => x.name);
      for (const row of data[table]) {
        // These are worked out below, so older backups do not need them.
        if (table === "readings") {
          row.kind = null;
          row.characters = null;
        }
        check(cols.every((k) => Object.hasOwn(row, k)));
        if (table === "settings") {
          if (
            !retiredSettings.includes(row.k) &&
            (user.owner || !ownerSettings.includes(row.k))
          )
            setting(store, row.k, JSON.parse(row.v));
        } else if (table === "saved") saveWord(store, row);
        else {
          if (table === "readings") {
            check(
              statuses.includes(row.status) &&
                choices.level.includes(row.level),
            );
            const body = JSON.parse(row.body);
            check(
              Array.isArray(body) &&
                body.length &&
                body.every((para) => Array.isArray(para) && para.length),
            );
            const sentences = body.flat();
            check(
              sentences.some((s) => s.id === row.position) &&
                sentences.every(
                  (s) =>
                    typeof s.id === "string" &&
                    typeof s.en === "string" &&
                    typeof s.zh === "string" &&
                    Array.isArray(s.tokens) &&
                    s.tokens.map((t) => t.w).join("") === s.zh &&
                    s.tokens.every((t) => s.zh.slice(t.at, t.end) === t.w),
                ),
            );
          }
          run(
            "insert into " +
              table +
              " values(" +
              cols.map(() => "?").join(",") +
              ")",
            ...cols.map((k) => row[k]),
          );
        }
      }
    }
    store.fillKinds();
    // An older backup does not have readings that were added since. Add them
    // here, so that a failure undoes the whole restore.
    store.updateLibrary((write) => write());
    // Places from readings opened before this belong to the old data.
    run("insert or replace into resets select id,? from readings", Date.now());
  });
}
// The person's own settings with the owner's provider choices.
function prefsOf(user) {
  const p = storeOf(user.id).prefs();
  if (!user.owner) {
    const owner = storeOf("owner").prefs();
    for (const k of ownerSettings) p[k] = owner[k];
  }
  return p;
}
function visible(user, p) {
  if (user.owner) return p;
  return Object.fromEntries(
    Object.entries(p).filter(([k]) => !ownerSettings.includes(k)),
  );
}
async function api(action, b, user) {
  check(user.owner || !ownerActions.includes(action), "Owner only");
  check(user.ai || !aiActions.includes(action), "AI use is not allowed");
  const store = storeOf(user.id),
    { all, one, run, tx, rate, expose } = store;
  const p = prefsOf(user),
    ed = p.edition,
    offset = Math.max(0, Math.floor(+b.page || 0)) * 25;
  // Words that reached the review stage before 0.9.0 also count as known.
  const state = "case when known=1 or state='Review' then 'Known' else 'New' end";
  switch (action) {
    case "settings":
      return {
        p: visible(user, p),
        editions: Object.keys(editions),
        login: accounts.loginEnabled(),
        user: { id: user.id, name: user.name, owner: user.owner },
        generation: user.ai && !!p.model,
      };
    case "save": {
      check(
        user.owner || !Object.keys(b).some((k) => ownerSettings.includes(k)),
        "Owner only",
      );
      tx(() =>
        Object.entries(withMatchingModel(p, b)).forEach(([k, v]) =>
          setting(store, k, v),
        ),
      );
      return visible(user, prefsOf(user));
    }
    case "users":
      return accounts.listUsers();
    case "addUser":
      await accounts.addUser(b.name, b.password);
      break;
    case "changeUser":
      check(typeof b.id === "string" && b.id !== "owner");
      if (b.password !== undefined)
        await accounts.resetPassword(b.id, b.password);
      if (b.ai !== undefined) {
        accounts.allowAi(b.id, b.ai === true);
        if (b.ai !== true && stores.has(b.id)) cancelAll(stores.get(b.id));
      }
      break;
    case "removeUser":
      check(accounts.listUsers().some((u) => u.id === b.id));
      // Remove the account last, so that a failure can be tried again. Only an
      // open database can have a running job.
      if (stores.has(b.id)) cancelAll(stores.get(b.id));
      deleteStore(b.id);
      accounts.removeUser(b.id);
      break;
    case "rename":
      accounts.rename(user.id, b.name);
      break;
    case "key":
      saveKey(b.provider, b.key);
      break;
    case "models":
      return provider(p);
    case "speech": {
      const audio = speech(b);
      check(audio, "No recording");
      return audio;
    }
    case "library": {
      const cols =
        "id,title,en,level,status,position,inside,total,updated,kind,characters";
      const where = [],
        params = [];
      if (b.level) {
        where.push("level=?");
        params.push(b.level);
      }
      if (b.status) {
        where.push("status=?");
        params.push(b.status);
      }
      if (b.q) {
        if ([...b.q].length >= 3) {
          where.push(
            "rowid IN (select rowid from reading_search where reading_search match ?)",
          );
          params.push('"' + b.q.replaceAll('"', '""') + '"');
        } else {
          where.push("instr(lower(search),lower(?))");
          params.push(b.q);
        }
      }
      const matching = where.length ? " where " + where.join(" and ") : "";
      const counts = Object.fromEntries(
        all(
          "select kind,count(*) n from readings" + matching + " group by kind",
          ...params,
        ).map((x) => [x.kind, x.n]),
      );
      if (b.kind) {
        check(kinds.includes(b.kind));
        where.push("kind=?");
        params.push(b.kind);
      }
      const condition = where.length ? " where " + where.join(" and ") : "";
      return {
        counts,
        resume: one(
          "select " +
            cols +
            " from readings where status='In progress' order by updated desc limit 1",
        ),
        rows: all(
          "select " +
            cols +
            " from readings" +
            condition +
            " order by updated desc,level,id limit 26 offset ?",
          ...params,
          offset,
        ),
      };
    }
    case "read":
    case "position":
    case "status": {
      const r = one("select * from readings where id=?", b.id);
      check(r, "Reading unavailable");
      const body = JSON.parse(r.body);
      if (action === "position") {
        check(body.flat().some((s) => s.id === b.position));
        // Another device has since finished or reset the reading. This place
        // belongs to the reading as it was.
        if (b.status !== undefined && b.status !== r.status) break;
        const reset = one("select time from resets where id=?", b.id)?.time;
        if (b.opened < reset) break;
        // Requests from one tab can arrive in another order than they were sent.
        if (b.tab !== undefined) {
          check(typeof b.tab === "string" && b.tab.length <= 20);
          check(Number.isSafeInteger(b.turn));
          const key = [user.id, b.id, b.tab].join(" ");
          if (b.turn < turns.get(key)) break;
          // Forget the tabs that have been quiet the longest.
          turns.delete(key);
          turns.set(key, b.turn);
          if (turns.size > 1000) turns.delete(turns.keys().next().value);
        }
        run(
          "update readings set position=?,updated=? where id=?",
          b.position,
          Date.now(),
          b.id,
        );
        break;
      }
      if (action === "status") {
        check(statuses.includes(b.status));
        tx(() => {
          if (b.status === "Read" && r.status !== "Read")
            for (const s of body.flat())
              for (const t of s.tokens.filter((t) => t.word)) expose(t.w, s.zh);
          run(
            "update readings set status=?,updated=?,position=? where id=?",
            b.status,
            Date.now(),
            // A finished or reset reading opens at the start next time.
            b.status === "In progress" ? r.position : body[0][0].id,
            b.id,
          );
          run("insert or replace into resets values(?,?)", b.id, Date.now());
        });
        return { opened: Date.now() };
      }
      if (r.status === "Unread") r.status = "In progress";
      run(
        "update readings set status=?,updated=? where id=?",
        r.status,
        Date.now(),
        r.id,
      );
      const familiar = all(
        "select w from learning where known=1 or state='Review'",
      ).map((x) => x.w);
      const file = library.find((x) => x.id === r.id);
      const notes = file?.notes ?? [];
      const { body: [[titleSentence]] } = prepare(
        r.id + ".title",
        [[{
          zh: r.title ?? "",
          en: r.en,
          words: file?.titleWords,
          phrases: file?.titlePhrases,
        }]],
        new Map(),
        r.level,
      );
      return { ...r, body, titleSentence, familiar, notes, opened: Date.now() };
    }
    case "word": {
      const w = b.w;
      check(typeof w === "string" && w.length <= 80);
      if (b.exposure) expose(w, String(b.context || "").slice(0, 4000));
      return {
        w,
        reviews: all(
          "select rating,time from history where w=? order by id desc limit 20",
          w,
        ),
        forms: formsOf(w),
        level: one("select level from members where edition=? and w=?", ed, w)
          ?.level,
        ...one(
          "select *, " + state + " familiarity from learning where w=?",
          w,
        ),
        saved: !!one("select 1 from saved where w=?", w),
      };
    }
    case "rate":
      rate(b.w, b.rating);
      break;
    case "known":
      check(typeof b.w === "string" && b.w && typeof b.known === "boolean");
      run(
        "insert into learning(w,known) values(?,?) on conflict(w) do update set known=excluded.known",
        b.w,
        +b.known,
      );
      if (!b.known)
        run(
          "update learning set state='Relearning' where w=? and state='Review'",
          b.w,
        );
      break;
    // The page asks once to show what would change, then again with apply.
    case "importAnki": {
      check(typeof b.text === "string");
      check(b.apply === undefined || typeof b.apply === "boolean");
      const { words, missing, skipped } = wordsFromAnki(b.text);
      check(
        words.length,
        "No dictionary words found. Choose a text file exported from Anki.",
      );
      const known = new Set(
        all("select w from learning where known=1 or state='Review'").map(
          (x) => x.w,
        ),
      );
      const added = words.filter((w) => !known.has(w));
      const levels = {};
      for (const w of added) {
        const level =
          one("select level from members where edition=? and w=?", ed, w)
            ?.level ?? 0;
        levels[level] = (levels[level] ?? 0) + 1;
      }
      if (b.apply)
        tx(() =>
          added.forEach((w) =>
            run(
              "insert into learning(w,known) values(?,1) on conflict(w) do update set known=1",
              w,
            ),
          ),
        );
      return {
        added: added.length,
        already: words.length - added.length,
        missing: missing.length,
        skipped,
        levels,
      };
    }
    case "saveWord":
      // A word saved in another tab keeps its example.
      saveWord(store, b, "insert or ignore");
      break;
    case "unsaveWord":
      run("delete from saved where w=?", b.w);
      break;
    case "exportAnki":
      return { text: ankiFile(all("select * from saved order by rowid")) };
    case "clearSaved":
      run("delete from saved");
      break;
    case "character":
      return {
        known: one("select known from characters where c=?", b.c)?.known,
        forms: formsOf(b.c),
        words: all(
          "select w,level from members where edition=? and instr(w,?) order by level,w",
          ed,
          b.c,
        ),
      };
    case "charKnow":
      check([...b.c].length === 1 && typeof b.known === "boolean");
      run("insert or replace into characters values(?,?)", b.c, +b.known);
      break;
    case "vocab": {
      const rows = all(
        "select m.w,m.level," +
          state +
          " as familiarity from members m join words d on d.w=m.w left join learning l on m.w=l.w where m.edition=? and (?=0 or m.level=?) and instr(d.search,?) and (?='' or " +
          state +
          "=?) order by m.level,m.w limit 26 offset ?",
        ed,
        b.level,
        b.level,
        fold(b.q),
        b.state,
        b.state,
        offset,
      );
      const scope = all(
        "select m.w," +
          state +
          " s from members m left join learning l on m.w=l.w where edition=? and (?=0 or level=?)",
        ed,
        b.level,
        b.level,
      );
      const chars = new Set(
        scope.flatMap((r) => [...r.w].filter((c) => /\p{Script=Han}/u.test(c))),
      );
      return {
        saved: all("select w,py,en,zh from saved order by rowid"),
        rows: rows.map((r) => ({ ...r, form: formsOf(r.w)[0] })),
        words: scope.length,
        known: scope.filter((r) => r.s === "Known").length,
        chars: chars.size,
        charKnown: all("select c from characters where known=1").filter((r) =>
          chars.has(r.c),
        ).length,
      };
    }
    case "review":
      return all(
        "select w,context,due,state from learning where known=0 and due<=? order by due limit 25",
        new Date().toISOString(),
      );
    case "generate":
      check(choices.level.includes(b.level) && [3, 6, 12].includes(b.length));
      return batch(
        store,
        {
          ...p,
          level: b.level,
          topic: String(b.topic || "").slice(0, 400),
          length: b.length,
        },
        b.quantity,
      );
    case "jobs":
      // A restored backup can lack a reading that was generated later.
      return all(
        `select j.id,j.batch,j.status,j.error,r.title from jobs j left join readings r on r.id=j.id where j.status!='Saved' or r.id is not null and j.batch=(select batch from jobs order by rowid desc limit 1) order by j.rowid`,
      );
    case "retry": {
      const failed = one(
        "select request from jobs where id=? and status in ('Failed','Cancelled')",
        b.id,
      );
      if (failed) {
        const previous = JSON.parse(failed.request);
        run(
          "update jobs set status='Queued',error='',request=? where id=?",
          JSON.stringify({
            ...previous,
            model: p.model,
            provider: p.provider,
            ollama: p.ollama,
          }),
          b.id,
        );
        drain();
      }
      break;
    }
    case "cancel":
      cancel(store, b.batch);
      break;
    case "backup":
      return {
        version: 1,
        ...Object.fromEntries(
          tables.map((t) => [t, all("select * from " + t)]),
        ),
      };
    case "restore":
      check(
        !one("select 1 from jobs where status in ('Queued','Generating')"),
        "Finish or cancel generation first",
      );
      restore(store, user, b);
      break;
    default:
      throw Error("Unknown action");
  }
  return { ok: true };
}
const files = {
  "/logo.svg": ["logo.svg", "image/svg+xml"],
  "/lulu.webp": ["lulu.webp", "image/webp"],
  "/icon-180.png": ["icon-180.png", "image/png"],
  "/icon-512.png": ["icon-512.png", "image/png"],
  "/manifest.webmanifest": ["manifest.webmanifest", "application/manifest+json"],
  "/": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/icons.js": ["icons.js", "text/javascript"],
  "/lang.js": ["lang.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
};
// A page opened by one person must not act for another who has since signed in
// with the same browser, so the page says whose it is.
function personOf(req) {
  const user = accounts.userOf(req),
    page = req.headers["x-luludu-user"] ?? req.headers["x-fuxi-user"];
  return user && (!page || page === user.id) ? user : null;
}
function refuse(res) {
  res.writeHead(401, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Sign in" }));
}
storeOf("owner");
const server = http
  .createServer(async (req, res) => {
    try {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
      if (req.url === "/health") {
        res.end("ok");
        return;
      }
      // Image addresses end in ?v= and the version, so a browser fetches them again after an upgrade.
      const path = req.url.split("?")[0];
      if (req.method === "GET" && Object.hasOwn(files, path)) {
        const [file, type] = files[path];
        res.setHeader("Content-Type", type.startsWith("text/") ? type + "; charset=utf-8" : type);
        if (type.startsWith("image/")) res.setHeader("Cache-Control", "public, max-age=86400");
        res.end(readFileSync(new URL("./public/" + file, import.meta.url)));
        return;
      }
      if (req.method !== "POST" || !req.url.startsWith("/api/")) {
        res.writeHead(404).end();
        return;
      }
      check(
        req.headers["content-type"] === "application/json" &&
          (!req.headers.origin ||
            new URL(req.headers.origin).host === req.headers.host),
        "Origin rejected",
      );
      const action = req.url.slice(5);
      if (action !== "login" && !personOf(req)) return refuse(res);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        // Anyone can send a sign-in request, so keep it small.
        check(size <= (action === "login" ? 4000 : 200_000_000));
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks));
      let result = { ok: true };
      if (action === "login")
        res.setHeader(
          "Set-Cookie",
          await accounts.signIn(req, body.name, body.password),
        );
      else {
        // Look again, because the person may have been removed meanwhile.
        const user = personOf(req);
        if (!user) return refuse(res);
        if (action === "logout")
          res.setHeader("Set-Cookie", accounts.signOut(req));
        else if (action === "password")
          res.setHeader(
            "Set-Cookie",
            await accounts.changePassword(
              req,
              user.id,
              body.current,
              body.password,
            ),
          );
        else result = await api(action, body, user);
      }
      res.setHeader(
        "Content-Type",
        Buffer.isBuffer(result) ? "audio/mp4" : "application/json",
      );
      res.end(Buffer.isBuffer(result) ? result : JSON.stringify(result));
    } catch (e) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error:
            /^(Invalid |Enter |Configure |Select |Rate limit|Endpoint |Provider HTTP|Save an |Choose |Reading unavailable|Origin rejected|Finish or cancel|Set a password|Too many attempts|Wrong |Use |Choose |That username|Owner only|AI use|No recording|No dictionary words)/.test(
              e.message,
            )
              ? e.message
              : "Request failed",
        }),
      );
    }
  })
  .listen(Number(process.env.PORT || 3000), process.env.HOST || "127.0.0.1");

keepRecordingsCurrent();
process.on("SIGTERM", () => server.close(() => process.exit(0)));
