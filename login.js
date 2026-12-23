// Optional sign-in with one password. It is off until password.js saves one.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { join } from "node:path";

const dir = process.env.DATA_DIR || "var";
const file = join(dir, "login.json");
const cost = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const derive = (password, salt) =>
  promisify(scrypt)(password, Buffer.from(salt, "hex"), 64, cost);
const sessionLength = 30 * 24 * 60 * 60 * 1000;
const failureWindow = 15 * 60 * 1000;
const maxFailures = 5;

const load = () =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
function store(login) {
  writeFileSync(file + ".tmp", JSON.stringify(login), { mode: 0o600 });
  renameSync(file + ".tmp", file);
}
// Only the hash of a session token is stored, so the file cannot be used to
// sign in.
const tokenHash = (token) => createHash("sha256").update(token).digest("hex");

export async function setPassword(password) {
  if (password.length < 12) throw Error("Use at least 12 characters");
  const salt = randomBytes(16).toString("hex");
  const hash = (await derive(password, salt)).toString("hex");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Leaving out the old sessions signs out every device.
  store({ salt, hash, sessions: {} });
}

export const loginEnabled = () => load() !== null;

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

export function signedIn(req) {
  const login = load();
  if (!login) return process.env.REQUIRE_LOGIN !== "1";
  const token = sessionToken(req);
  return !!token && login.sessions[tokenHash(token)] > Date.now();
}

// The last X-Forwarded-For address is the one the reverse proxy added. Someone
// who connects directly can fake it, but checks still run one at a time.
const address = (req) =>
  (req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "")
    .split(",")
    .pop()
    .trim();
const failures = new Map();
let checking = false;

// Returns the cookie for a new session.
export async function signIn(req, password) {
  const login = load();
  if (!login) throw Error("Set a password on the server first");
  const now = Date.now();
  for (const [key, value] of failures)
    if (value.until <= now) failures.delete(key);
  const from = address(req);
  // One check uses about 128 MB, so a flood of them must not run together.
  if (checking || failures.get(from)?.count >= maxFailures)
    throw Error("Too many attempts. Try again later.");
  checking = true;
  let hash;
  try {
    hash = await derive(String(password), login.salt);
  } finally {
    checking = false;
  }
  if (!timingSafeEqual(hash, Buffer.from(login.hash, "hex"))) {
    const count = (failures.get(from)?.count ?? 0) + 1;
    failures.set(from, { count, until: now + failureWindow });
    console.warn("Failed sign-in from " + JSON.stringify(from));
    throw Error("Wrong password");
  }
  failures.delete(from);
  // Read again in case the password changed during the check.
  const current = load();
  if (current.hash !== login.hash) throw Error("Wrong password");
  const token = randomBytes(32).toString("base64url");
  const sessions = Object.entries(current.sessions).filter(
    ([, expires]) => expires > now,
  );
  sessions.push([tokenHash(token), now + sessionLength]);
  store({ ...current, sessions: Object.fromEntries(sessions) });
  return cookie(req, token, sessionLength / 1000);
}

// Ends the session on the server and returns a cookie that clears the browser's.
export function signOut(req) {
  const login = load(),
    token = sessionToken(req);
  if (login && token) {
    delete login.sessions[tokenHash(token)];
    store(login);
  }
  return cookie(req, "", 0);
}
