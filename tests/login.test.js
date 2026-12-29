import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import http from "node:http";

const data = mkdtempSync(join(tmpdir(), "luludu-login-"));
const env = { ...process.env, DATA_DIR: data, RECORDINGS_URL: "off" };
delete env.REQUIRE_LOGIN;
const password = "correct horse battery";
let child, url;
const post = (action, body = {}, headers = {}) =>
  fetch(url + "/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
const savePassword = (value) =>
  spawnSync(process.execPath, ["password.js"], { env, input: value + "\n" });
const cookieFrom = (res) => res.headers.get("set-cookie").split(";")[0];
async function stop() {
  child.kill();
  await once(child, "exit");
}
async function start(extra = {}) {
  const probe = http.createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((done) => probe.close(done));
  url = "http://127.0.0.1:" + port;
  child = spawn(process.execPath, ["server.js"], {
    env: { ...env, ...extra, PORT: String(port) },
    stdio: "ignore",
  });
  for (let i = 0; i < 200; i++) {
    if (await fetch(url + "/health").catch(() => null)) return;
    await delay(50);
  }
  throw Error("Startup failed");
}
before(() => start());
after(async () => {
  await stop();
  rmSync(data, { recursive: true });
});

test("the app stays open until a password is set, unless login is required", async () => {
  const settings = await post("settings");
  assert.equal(settings.status, 200);
  assert.equal((await settings.json()).login, false);
  await stop();
  await start({ REQUIRE_LOGIN: "1" });
  assert.equal((await post("settings")).status, 401);
  assert.equal((await post("login", { password: "" })).status, 400);
});

test("a password protects every action and is stored only as a hash", async () => {
  assert.equal(savePassword("7 chars").status, 1);
  assert.equal(savePassword(password).status, 0);
  const file = join(data, "login.json");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.doesNotMatch(readFileSync(file, "utf8"), /horse/);
  for (const action of ["settings", "backup", "restore", "key", "logout"])
    assert.equal((await post(action)).status, 401, action);
  assert.equal((await fetch(url + "/")).status, 200);
  assert.equal(
    (await post("settings", {}, { Cookie: "fuxi_session=guess" })).status,
    401,
  );
});

test("sign in, survive a restart, sign out and change the password", async () => {
  const res = await post("login", { name: "chris", password });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(res.headers.get("set-cookie"), /Secure/);
  const Cookie = cookieFrom(res);
  const token = Cookie.split("=")[1];
  assert.ok(!readFileSync(join(data, "login.json"), "utf8").includes(token));
  await stop();
  await start();
  const settings = await post("settings", {}, { Cookie });
  assert.equal((await settings.json()).login, true);

  // A saved API key is never sent back.
  await post("key", { provider: "OpenAI", key: "sk-fixture" }, { Cookie });
  for (const action of ["settings", "backup"])
    assert.doesNotMatch(
      await (await post(action, {}, { Cookie })).text(),
      /sk-fixture/,
    );

  assert.equal((await post("logout", {}, { Cookie })).status, 200);
  assert.equal((await post("settings", {}, { Cookie })).status, 401);
  const second = cookieFrom(await post("login", { name: "chris", password }));
  assert.equal(savePassword(password + "!").status, 0);
  assert.equal((await post("settings", {}, { Cookie: second })).status, 401);
  assert.equal(savePassword(password).status, 0);
});

test("HTTPS through a proxy uses a secure cookie", async () => {
  const proxy = { "X-Forwarded-Proto": "https" };
  const res = await post("login", { name: "chris", password }, proxy);
  assert.match(res.headers.get("set-cookie"), /^__Host-.*; Secure$/);
  const Cookie = cookieFrom(res);
  assert.equal((await post("settings", {}, { ...proxy, Cookie })).status, 200);
});

test("failed attempts are limited by address and large requests refused", async () => {
  // The proxy adds the last address. Earlier ones come from the client.
  const from = (n) => ({ "X-Forwarded-For": n + ", 203.0.113.1" });
  for (let i = 0; i < 5; i++) {
    const res = await post(
      "login",
      { name: "chris", password: "wrong" },
      from(i),
    );
    assert.equal((await res.json()).error, "Wrong username or password");
  }
  const blocked = await post("login", { name: "chris", password }, from(9));
  assert.match((await blocked.json()).error, /Too many attempts/);
  assert.equal((await post("login", { name: "chris", password })).status, 200);
  assert.equal(
    (await post("login", { password: "x".repeat(5000) })).status,
    400,
  );
});

test("a password for an unknown name does not create an owner", () => {
  const empty = mkdtempSync(join(tmpdir(), "luludu-empty-"));
  try {
    const result = spawnSync(process.execPath, ["password.js", "Nobody"], {
      env: { ...env, DATA_DIR: empty },
      input: password + "\n",
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No such username/);
    const blank = spawnSync(process.execPath, ["password.js", ""], {
      env: { ...env, DATA_DIR: empty },
      input: password + "\n",
      encoding: "utf8",
    });
    assert.match(blank.stderr, /No such username/);
    assert.equal(existsSync(join(empty, "login.json")), false);
  } finally {
    rmSync(empty, { recursive: true });
  }
});
