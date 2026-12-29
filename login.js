// Optional sign-in. It is off until password.js saves the owner's password.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { join } from "node:path";

const dir = process.env.DATA_DIR || "var";
const file = join(dir, "login.json");
const cost = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const sessionLength = 30 * 24 * 60 * 60 * 1000;
const failureWindow = 15 * 60 * 1000;

// Returns every account, or null when sign-in is off. Version 0.3.0 stored one
// password without a username. That account is the owner's.
function load() {
  if (!existsSync(file)) return null;
  const saved = JSON.parse(readFileSync(file, "utf8"));
  return saved.users ?? [{ id: "owner", name: "", ai: true, ...saved }];
}
function store(users) {
  // password.js may write at the same time, so each process has its own copy.
  const copy = file + "." + process.pid + ".tmp";
  writeFileSync(copy, JSON.stringify({ users }), { mode: 0o600 });
  renameSync(copy, file);
}
// Changes one account. Read the file at the last moment, because another
// request may have changed it.
function change(id, edit) {
  const users = load() ?? [];
  const user = users.find((u) => u.id === id);
  if (!user) throw Error("Invalid request");
  edit(user, users);
  store(users);
}

// Hashing uses about 128 MB, so requests take turns. A flood is refused.
let turn = Promise.resolve(),
  waiting = 0;
async function inTurn(task) {
  if (waiting >= 5) throw Error("Too many attempts. Try again later.");
  waiting++;
  const result = turn.then(task);
  turn = result.catch(() => {});
  try {
    return await result;
  } finally {
    waiting--;
  }
}
const derive = (password, salt) =>
  promisify(scrypt)(password, Buffer.from(salt, "hex"), 64, cost);
async function newPassword(password) {
  if (typeof password !== "string" || password.length < 8)
    throw Error("Use at least 8 characters");
  // The server limits the size of a sign-in request.
  if (password.length > 200) throw Error("Use at most 200 characters");
  const salt = randomBytes(16).toString("hex");
  const hash = (await inTurn(() => derive(password, salt))).toString("hex");
  return { salt, hash };
}

// Names that look the same count as the same name.
const nameKey = (name) => name.normalize("NFKC").trim().toLowerCase();
function checkedName(name, users, id) {
  if (typeof name !== "string") throw Error("Choose a username");
  const clean = name.normalize("NFKC").trim();
  if (clean.length > 40) throw Error("Use at most 40 characters");
  if (!clean || /\p{C}/u.test(clean))
    throw Error("Choose a username");
  if (users.some((u) => u.id !== id && nameKey(u.name) === nameKey(clean)))
    throw Error("That username is taken");
  return clean;
}

// Only the hash of a session token is stored, so the file cannot be used to
// sign in.
const tokenHash = (token) => createHash("sha256").update(token).digest("hex");

// Browsers accept a __Host- cookie only over HTTPS, and other subdomains
// cannot set one. Plain HTTP on a home network needs the ordinary name.
const overHttps = (req) => req.headers["x-forwarded-proto"] === "https";
const cookieName = (req) =>
  overHttps(req) ? "__Host-fuxi_session" : "fuxi_session";
function cookie(req, value, seconds) {
  return (
    cookieName(req) +
    "=" +
    value +
    "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
    seconds +
    (overHttps(req) ? "; Secure" : "")
  );
}
function sessionToken(req) {
  const start = cookieName(req) + "=";
  return (req.headers.cookie ?? "")
    .split("; ")
    .find((part) => part.startsWith(start))
    ?.slice(start.length);
}
function addSession(req, user) {
  const now = Date.now(),
    token = randomBytes(32).toString("base64url");
  user.sessions = Object.fromEntries(
    Object.entries(user.sessions).filter(([, expires]) => expires > now),
  );
  user.sessions[tokenHash(token)] = now + sessionLength;
  return cookie(req, token, sessionLength / 1000);
}

export const loginEnabled = () => load() !== null;

const summary = ({ id, name, ai }) => ({
  id,
  name,
  owner: id === "owner",
  ai: id === "owner" || ai === true,
});
// Returns the person making a request, or null if they must sign in.
export function userOf(req) {
  const users = load();
  if (!users)
    return process.env.REQUIRE_LOGIN === "1"
      ? null
      : summary({ id: "owner", name: "" });
  const token = sessionToken(req);
  if (!token) return null;
  const key = tokenHash(token);
  const user = users.find(
    (u) => Object.hasOwn(u.sessions, key) && u.sessions[key] > Date.now(),
  );
  return user ? summary(user) : null;
}

// The last X-Forwarded-For address is the one the reverse proxy added. Someone
// who connects directly can fake it, but hashing still limits their speed.
const address = (req) =>
  (req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "")
    .split(",")
    .pop()
    .trim();
const failures = new Map();
// Runs a password check. Five failures block one name from one address, so
// that others in the household can still sign in. Twenty block the address.
// Counting takes turns too, so requests sent together cannot pass the limit.
const limited = (req, name, verify, wrong = "Wrong username or password") =>
  inTurn(() => countFailures(req, name, verify, wrong));
async function countFailures(req, name, verify, wrong) {
  const now = Date.now(),
    from = address(req);
  for (const [key, value] of failures)
    if (value.until <= now) failures.delete(key);
  const limits = [
    [JSON.stringify([from, name]), 5],
    [from, 20],
  ];
  if (limits.some(([key, most]) => failures.get(key)?.count >= most))
    throw Error("Too many attempts. Try again later.");
  if (await verify()) {
    failures.delete(limits[0][0]);
    return;
  }
  for (const [key] of limits)
    failures.set(key, {
      count: (failures.get(key)?.count ?? 0) + 1,
      until: now + failureWindow,
    });
  console.warn("Failed sign-in from " + JSON.stringify(from));
  throw Error(wrong);
}
async function matches(user, password) {
  // Hash for an unknown name too. Otherwise the answer time reveals names.
  const { salt, hash } = user ?? { salt: "00", hash: "00".repeat(64) };
  const given = await derive(String(password), salt);
  return timingSafeEqual(given, Buffer.from(hash, "hex")) && !!user;
}

// Returns the cookie for a new session.
export async function signIn(req, name, password) {
  const users = load();
  if (!users) throw Error("Set a password on the server first");
  const key = nameKey(String(name ?? ""));
  // The owner has no username until the first sign-in, which sets it.
  const user =
    users.find((u) => u.name && nameKey(u.name) === key) ??
    users.find((u) => !u.name);
  await limited(req, key.slice(0, 40), () => matches(user, password));
  let result;
  change(user.id, (current, all) => {
    // The password may have changed during the check.
    if (current.hash !== user.hash) throw Error("Wrong username or password");
    current.name ||= checkedName(name, all, current.id);
    result = addSession(req, current);
  });
  return result;
}

// Ends the session on the server and returns a cookie that clears the browser's.
export function signOut(req) {
  const user = userOf(req),
    token = sessionToken(req);
  if (user && token)
    change(user.id, (u) => delete u.sessions[tokenHash(token)]);
  return cookie(req, "", 0);
}

// Signs out the person's other devices and returns a new cookie for this one.
export async function changePassword(req, id, current, password) {
  const user = load()?.find((u) => u.id === id);
  if (!user) throw Error("Set a password on the server first");
  await limited(
    req,
    nameKey(user.name),
    () => matches(user, current),
    "Wrong current password",
  );
  const secret = await newPassword(password);
  let result;
  change(id, (u) => {
    // This device may have signed out during the check.
    if (
      u.hash !== user.hash ||
      !Object.hasOwn(u.sessions, tokenHash(sessionToken(req) ?? ""))
    )
      throw Error("Wrong username or password");
    Object.assign(u, secret, { sessions: {} });
    result = addSession(req, u);
  });
  return result;
}

export function rename(id, name) {
  change(id, (user, users) => (user.name = checkedName(name, users, id)));
}

export const listUsers = () =>
  (load() ?? []).filter((u) => u.id !== "owner").map(summary);

export async function addUser(name, password) {
  const before = load();
  if (!before) throw Error("Set a password on the server first");
  checkedName(name, before);
  const secret = await newPassword(password);
  const users = load();
  users.push({
    id: randomBytes(8).toString("hex"),
    name: checkedName(name, users),
    ai: false,
    ...secret,
    sessions: {},
  });
  store(users);
}

export async function resetPassword(id, password) {
  const secret = await newPassword(password);
  change(id, (user) => Object.assign(user, secret, { sessions: {} }));
}

export const allowAi = (id, ai) => change(id, (user) => (user.ai = ai));

export function removeUser(id) {
  if (id === "owner") throw Error("Invalid request");
  change(id, (user, users) => users.splice(users.indexOf(user), 1));
}

// Used by password.js. Without a name it sets the owner's password.
export async function setPassword(password, name) {
  const named = name !== undefined;
  const find = () =>
    load()?.find((u) =>
      named ? u.name && nameKey(u.name) === nameKey(name) : u.id === "owner",
    );
  if (named && !find()) throw Error("No such username");
  const secret = await newPassword(password);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!load())
    store([{ id: "owner", name: "", ai: true, ...secret, sessions: {} }]);
  const user = find();
  if (!user) throw Error("No such username");
  change(user.id, (u) => Object.assign(u, secret, { sessions: {} }));
  return user.name;
}
