import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import http from "node:http";

const data = mkdtempSync(join(tmpdir(), "fuxi-users-"));
const env = { ...process.env, DATA_DIR: data };
delete env.REQUIRE_LOGIN;
const ownerPassword = "owner password",
  annaPassword = "anna password";
let child, url, mock, owner, anna, annaId;
let waiting = 0;
const post = (action, body = {}, Cookie = "") =>
  fetch(url + "/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie },
    body: JSON.stringify(body),
  });
async function ok(action, body, cookie) {
  const res = await post(action, body, cookie);
  const json = await res.json();
  assert.equal(res.status, 200, action + " " + JSON.stringify(json));
  return json;
}
async function refused(action, body, cookie, message) {
  const res = await post(action, body, cookie);
  assert.equal(res.status, 400, action);
  assert.match((await res.json()).error, message);
}
async function signIn(name, password) {
  const res = await post("login", { name, password });
  assert.equal(res.status, 200, name);
  return res.headers.get("set-cookie").split(";")[0];
}
const loginFile = () =>
  JSON.parse(readFileSync(join(data, "login.json"), "utf8"));
async function stop() {
  child.kill();
  await once(child, "exit");
}
async function start() {
  const probe = http.createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((done) => probe.close(done));
  url = "http://127.0.0.1:" + port;
  child = spawn(process.execPath, ["server.js"], {
    env: { ...env, PORT: String(port) },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 200; i++) {
    if (await fetch(url + "/health").catch(() => null)) return;
    await delay(50);
  }
  throw Error("Startup failed");
}
before(async () => {
  // A slow Ollama server.
  mock = http.createServer(async (req, res) => {
    for await (const chunk of req);
    waiting++;
    await delay(400);
    waiting--;
    res.end(
      JSON.stringify({
        message: {
          content: JSON.stringify({
            title: "早上",
            english: "Morning",
            paragraphs: [[{ zh: "今天下雨。", en: "It is raining today." }]],
          }),
        },
      }),
    );
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  await start();
});
after(async () => {
  await stop();
  mock.close();
  rmSync(data, { recursive: true });
});

test("a 0.3.0 installation keeps its data, password and session", async () => {
  await ok("known", { w: "学生", known: true });
  await ok("save", { level: 4 });
  spawnSync(process.execPath, ["password.js"], {
    env,
    input: ownerPassword + "\n",
  });
  // Rewrite the file the way 0.3.0 stored it.
  const { salt, hash, sessions } = loginFile().users[0];
  writeFileSync(
    join(data, "login.json"),
    JSON.stringify({ salt, hash, sessions }),
  );
  await refused("login", { name: "", password: ownerPassword }, "", /username/);
  owner = await signIn("Chris", ownerPassword);
  const settings = await ok("settings", {}, owner);
  assert.deepEqual(settings.user, { id: "owner", name: "Chris", owner: true });
  assert.equal(settings.p.level, 4);
  assert.equal((await ok("word", { w: "学生" }, owner)).known, 1);
  // Later the username must match, in any case or width.
  await refused("login", { name: "x", password: ownerPassword }, "", /Wrong/);
  await signIn(" ＣＨＲＩＳ ", ownerPassword);
});

test("the owner adds people with their own settings, progress and backups", async () => {
  await refused(
    "addUser",
    { name: "chris ", password: annaPassword },
    owner,
    /taken/,
  );
  await refused("addUser", { name: "Anna", password: "short" }, owner, /8/);
  await ok("addUser", { name: "Anna", password: annaPassword }, owner);
  [{ id: annaId }] = await ok("users", {}, owner);
  anna = await signIn("anna", annaPassword);

  const settings = await ok("settings", {}, anna);
  assert.equal(settings.p.level, 1);
  assert.equal(settings.generation, false);
  assert.ok(!("ollama" in settings.p) && !("model" in settings.p));
  assert.equal(
    (await ok("library", { level: 0, q: "", status: "" }, anna)).rows.length,
    26,
  );
  await ok("rate", { w: "朋友", rating: 3 }, anna);
  await ok("status", { id: "starter-3", status: "Read" }, anna);
  assert.equal((await ok("word", { w: "学生" }, anna)).known, undefined);
  assert.equal((await ok("word", { w: "朋友" }, owner)).state, undefined);
  const mine = await ok("backup", {}, owner);
  assert.equal(mine.history.length, 0);
  assert.equal(
    mine.readings.find((r) => r.id === "starter-3").status,
    "Unread",
  );
});

test("other people cannot use owner actions, owner settings or AI", async () => {
  for (const action of [
    "key",
    "models",
    "users",
    "addUser",
    "changeUser",
    "removeUser",
  ])
    await refused(action, { id: annaId, ai: true }, anna, /Owner only/);
  for (const k of ["provider", "model", "models", "ollama", "region"])
    await refused("save", { [k]: "x" }, anna, /Owner only/);
  for (const action of ["generate", "retry", "speech", "voices"])
    await refused(action, { text: "你好" }, anna, /AI use/);

  await ok("save", { model: "owner-model" }, owner);
  const backup = await ok("backup", {}, owner);
  await ok("restore", backup, anna);
  assert.equal((await ok("settings", {}, anna)).p.level, 4);
  const annaBackup = await ok("backup", {}, anna);
  assert.ok(!annaBackup.settings.some((x) => x.k === "model"));
  await ok("save", { level: 2 }, anna);
  assert.equal((await ok("settings", {}, owner)).p.level, 4);
  assert.equal((await ok("settings", {}, owner)).p.model, "owner-model");
});

test("a person allowed to use AI generates readings only they can see", async () => {
  await ok(
    "save",
    { ollama: "http://127.0.0.1:" + mock.address().port },
    owner,
  );
  await ok("changeUser", { id: annaId, ai: true }, owner);
  assert.equal((await ok("settings", {}, anna)).generation, true);
  await ok("generate", { level: 1, length: 3, quantity: 1 }, anna);
  let jobs;
  for (let i = 0; i < 100; i++) {
    jobs = await ok("jobs", {}, anna);
    if (jobs[0].status === "Saved") break;
    await delay(50);
  }
  assert.equal(jobs[0].status, "Saved");
  assert.equal((await ok("jobs", {}, owner)).length, 0);
  await refused("read", { id: jobs[0].id }, owner, /unavailable/);
});

test("passwords: changing one ends other sessions, and the owner can reset one", async () => {
  const other = await signIn("Anna", annaPassword);
  await refused(
    "password",
    { current: "nope", password: "new password" },
    anna,
    /Wrong/,
  );
  const res = await post(
    "password",
    { current: annaPassword, password: "new password" },
    anna,
  );
  assert.equal(res.status, 200);
  const changed = res.headers.get("set-cookie").split(";")[0];
  assert.equal((await post("settings", {}, other)).status, 401);
  assert.equal((await post("settings", {}, changed)).status, 200);
  await ok("rename", { name: "安娜" }, changed);
  await refused("rename", { name: "CHRIS" }, changed, /taken/);
  await ok("changeUser", { id: annaId, password: annaPassword }, owner);
  assert.equal((await post("settings", {}, changed)).status, 401);
  anna = await signIn("安娜", annaPassword);
  await refused("changeUser", { id: "owner", ai: false }, owner, /./);
  await refused("removeUser", { id: "owner" }, owner, /./);
});

test("removing a person during generation deletes everything and keeps the server running", async () => {
  await ok("generate", { level: 1, length: 3, quantity: 5 }, anna);
  for (let i = 0; i < 100 && !waiting; i++) await delay(20);
  assert.equal(waiting, 1);
  assert.equal(readdirSync(join(data, "users")).length, 1);
  await ok("removeUser", { id: annaId }, owner);
  assert.equal((await post("settings", {}, anna)).status, 401);
  await refused("login", { name: "安娜", password: annaPassword }, "", /Wrong/);
  await delay(900);
  assert.deepEqual(readdirSync(join(data, "users")), []);
  assert.deepEqual(await ok("users", {}, owner), []);
  assert.equal((await ok("settings", {}, owner)).p.level, 4);
});

test("a page opened by one person cannot act for another", async () => {
  const res = await fetch(url + "/api/save", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Fuxi-User": annaId,
      Cookie: owner,
    },
    body: JSON.stringify({ level: 6 }),
  });
  assert.equal(res.status, 401);
  assert.equal((await ok("settings", {}, owner)).p.level, 4);
});

test("signing out during a password change does not sign the device back in", async () => {
  const here = await signIn("Chris", ownerPassword);
  const pending = post(
    "password",
    { current: ownerPassword, password: "another password" },
    here,
  );
  await delay(50);
  await ok("logout", {}, here);
  assert.equal((await pending).status, 400);
  owner = await signIn("Chris", ownerPassword);
});

test("a saved Azure voice survives while Azure is unavailable", async () => {
  await ok("addUser", { name: "Cai", password: "cai password" }, owner);
  const { id } = (await ok("users", {}, owner)).find((u) => u.name === "Cai");
  const cai = await signIn("Cai", "cai password");
  await ok("key", { provider: "Azure", key: "fixture" }, owner);
  await ok("changeUser", { id, ai: true }, owner);
  await ok("save", { engine: "Azure" }, cai);
  await ok("save", { voice: "zh-CN-XiaoxiaoNeural" }, cai);
  await ok("changeUser", { id, ai: false }, owner);
  const p = await ok("save", { voice: "device-id" }, cai);
  assert.deepEqual([p.engine, p.voice], ["Device", "device-id"]);
  await ok("changeUser", { id, ai: true }, owner);
  const back = (await ok("settings", {}, cai)).p;
  assert.deepEqual(
    [back.engine, back.voice],
    ["Azure", "zh-CN-XiaoxiaoNeural"],
  );
});

test("a damaged database does not stop the owner removing someone", async () => {
  await ok("addUser", { name: "Dan", password: "dan password" }, owner);
  const { id } = (await ok("users", {}, owner)).find((u) => u.name === "Dan");
  writeFileSync(join(data, "users", id + ".sqlite"), "not a database");
  await ok("removeUser", { id }, owner);
  assert.ok(!existsSync(join(data, "users", id + ".sqlite")));
  await refused("removeUser", { id }, owner, /./);
});

test("the longest allowed password can sign in", async () => {
  const long = "密".repeat(200);
  await refused(
    "addUser",
    { name: "Eve", password: long + "密" },
    owner,
    /200/,
  );
  await ok("addUser", { name: "Eve", password: long }, owner);
  await signIn("Eve", long);
});

test("wrong passwords sent together cannot pass the limit", async () => {
  await ok("addUser", { name: "Fay", password: "fay password" }, owner);
  const wrong = () => post("login", { name: "Fay", password: "wrong" });
  for (let i = 0; i < 3; i++) await wrong();
  const errors = await Promise.all(
    [1, 2, 3, 4, 5].map(async () => (await (await wrong()).json()).error),
  );
  assert.equal(errors.filter((e) => /Wrong/.test(e)).length, 2);
});

test("one person's wrong passwords do not block another", async () => {
  await ok("addUser", { name: "Ben", password: "ben password" }, owner);
  for (let i = 0; i < 5; i++)
    await refused("login", { name: "Ben", password: "wrong" }, "", /Wrong/);
  await refused(
    "login",
    { name: "ben", password: "ben password" },
    "",
    /Too many/,
  );
  await signIn("Chris", ownerPassword);
  assert.ok(existsSync(join(data, "reader.sqlite")));
});
