// Sets the sign-in password: node password.js
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { setPassword } from "./login.js";

// Discard the terminal echo so the password is not shown.
const hidden = new Writable({ write: (chunk, encoding, done) => done() });
const terminal = process.stdin.isTTY === true;
if (terminal) process.stdout.write("New password (12 characters or more): ");
const lines = createInterface({
  input: process.stdin,
  output: hidden,
  terminal,
});
let password = "";
for await (const line of lines) {
  password = line;
  break;
}
lines.close();
if (terminal) console.log();
try {
  await setPassword(password);
  console.log("Password saved. All devices are signed out.");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
