import http from "node:http";
import { readFileSync } from "node:fs";
import {
  all,
  one,
  run,
  tx,
  editions,
  dictionary,
  defaults,
  prefs,
  rate,
  expose,
  fold,
  library,
} from "./core.js";
import { saveKey, batch, cancel, drain, provider, azure } from "./providers.js";
import { loginEnabled, signedIn, signIn, signOut } from "./login.js";
const statuses = ["Unread", "In progress", "Read"];
const choices = {
  status: statuses,
  edition: Object.keys(editions),
  level: [1, 2, 3, 4, 5, 6],
  immersion: ["English", "1", "2", "3", "4", "5", "6", "中文"],
  translation: ["Hidden", "On demand", "Shown"],
  pinyin: ["All", "Unfamiliar", "Off"],
  provider: ["Ollama", "OpenAI", "Gemini", "Claude"],
  engine: ["Device", "Azure"],
};
function check(ok, msg = "Invalid request") {
  if (!ok) throw Error(msg);
}
function setting(k, v) {
  check(Object.hasOwn(defaults, k));
  if (choices[k]) check(choices[k].includes(v));
  else if (k === "models" || k === "voices")
    check(
      v &&
        typeof v === "object" &&
        Object.entries(v).every(
          ([name, value]) =>
            choices[k === "models" ? "provider" : "engine"].includes(name) &&
            typeof value === "string" &&
            value.length <= 500,
        ),
    );
  else if (k === "speed") check(typeof v === "number" && v >= 0.5 && v <= 2);
  else check(typeof v === "string" && v.length <= 500);
  if (k === "ollama") {
    const u = new URL(v);
    check(
      !u.username &&
        !u.password &&
        !u.search &&
        !u.hash &&
        u.pathname === "/" &&
        ["http:", "https:"].includes(u.protocol),
    );
  }
  run("insert or replace into settings values(?,?)", k, JSON.stringify(v));
}
// A model ID belongs to one provider and a voice to one engine. When either
// choice changes, remember the old value and bring back the one last used.
function withMatchingChoices(current, changes) {
  const result = { ...changes };
  for (const [owner, value, saved] of [
    ["provider", "model", "models"],
    ["engine", "voice", "voices"],
  ]) {
    const next = changes[owner];
    if (next === undefined || next === current[owner]) continue;
    result[saved] = {
      ...current[saved],
      [current[owner]]: current[value],
    };
    result[value] ??= current[saved][next] ?? "";
  }
  return result;
}
const tables = ["readings", "learning", "history", "characters", "settings"];
function restore(data) {
  check(data?.version === 1);
  tx(() => {
    for (const table of tables) {
      check(Array.isArray(data[table]));
      run("delete from " + table);
      const cols = all("pragma table_info(" + table + ")").map((x) => x.name);
      for (const row of data[table]) {
        check(cols.every((k) => Object.hasOwn(row, k)));
        if (table === "settings") setting(row.k, JSON.parse(row.v));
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
  });
}
async function api(action, b) {
  const p = prefs(),
    ed = p.edition,
    offset = Math.max(0, Math.floor(+b.page || 0)) * 25;
  const state = "case when known=1 then 'Known' else coalesce(state,'New') end";
  switch (action) {
    case "settings":
      return {
        p,
        editions: Object.keys(editions),
        login: loginEnabled(),
      };
    case "save":
      tx(() =>
        Object.entries(withMatchingChoices(p, b)).forEach(([k, v]) =>
          setting(k, v),
        ),
      );
      return prefs();
    case "key":
      saveKey(b.provider, b.key);
      break;
    case "models":
      return provider(p);
    case "voices":
      return azure(p);
    case "speech":
      check(typeof b.text === "string" && b.text.length <= 4000);
      return azure(p, b.text);
    case "library": {
      const cols = "id,title,en,level,status,position,inside,total,updated";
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
      const condition = where.length ? " where " + where.join(" and ") : "";
      return {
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
            "update readings set status=?,updated=? where id=?",
            b.status,
            Date.now(),
            b.id,
          );
        });
        break;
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
      const notes = library.find((x) => x.id === r.id)?.notes ?? [];
      return { ...r, body, familiar, notes };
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
        forms: Object.hasOwn(dictionary, w) ? dictionary[w] : [],
        level: one("select level from members where edition=? and w=?", ed, w)
          ?.level,
        ...one(
          "select *, " + state + " familiarity from learning where w=?",
          w,
        ),
      };
    }
    case "rate":
      rate(b.w, b.rating);
      break;
    case "known":
      run(
        "insert into learning(w,known) values(?,?) on conflict(w) do update set known=excluded.known",
        b.w,
        +!!b.known,
      );
      break;
    case "character":
      return {
        known: one("select known from characters where c=?", b.c)?.known,
        forms: dictionary[b.c] || [],
        words: all(
          "select w,level from members where edition=? and instr(w,?) order by level,w",
          ed,
          b.c,
        ),
      };
    case "charKnow":
      check([...b.c].length === 1);
      run("insert or replace into characters values(?,?)", b.c, +!!b.known);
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
        rows: rows.map((r) => ({ ...r, form: dictionary[r.w]?.[0] })),
        words: scope.length,
        known: scope.filter((r) => ["Known", "Review"].includes(r.s)).length,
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
        {
          ...p,
          level: b.level,
          topic: String(b.topic || "").slice(0, 400),
          length: b.length,
        },
        b.quantity,
      );
    case "jobs":
      return all(
        `select j.id,j.batch,j.status,j.error,r.title from jobs j left join readings r on r.id=j.id where j.status!='Saved' or j.batch=(select batch from jobs order by rowid desc limit 1) order by j.rowid`,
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
        void drain();
      }
      break;
    }
    case "cancel":
      cancel(b.batch);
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
      restore(b);
      break;
    default:
      throw Error("Unknown action");
  }
  return { ok: true };
}
const files = {
  "/": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/lang.js": ["lang.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
};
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
      if (req.method === "GET" && Object.hasOwn(files, req.url)) {
        const [file, type] = files[req.url];
        res.setHeader("Content-Type", type + "; charset=utf-8");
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
      if (action !== "login" && !signedIn(req)) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Sign in" }));
        return;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        // Anyone can send a sign-in request, so keep it small.
        check(action !== "login" || size <= 2000);
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks));
      let result = { ok: true };
      if (action === "login")
        res.setHeader("Set-Cookie", await signIn(req, body.password));
      else if (action === "logout") res.setHeader("Set-Cookie", signOut(req));
      else result = await api(action, body);
      res.setHeader(
        "Content-Type",
        Buffer.isBuffer(result) ? "audio/mpeg" : "application/json",
      );
      res.end(Buffer.isBuffer(result) ? result : JSON.stringify(result));
    } catch (e) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error:
            /^(Invalid |Configure |Select |Rate limit|Endpoint |Provider HTTP|Save an |Choose |Reading unavailable|Origin rejected|Finish or cancel|Set a password|Too many attempts|Wrong password)/.test(
              e.message,
            )
              ? e.message
              : "Request failed",
        }),
      );
    }
  })
  .listen(Number(process.env.PORT || 3000), process.env.HOST || "127.0.0.1");

process.on("SIGTERM", () => server.close(() => process.exit(0)));
