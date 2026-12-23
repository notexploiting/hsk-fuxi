// Sets the owner's password: node password.js
// Sets another person's password: node password.js USERNAME
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { setPassword } from "./login.js";

// Discard the terminal echo so the password is not shown.
const hidden = new Writable({ write: (chunk, encoding, done) => done() });
const terminal = process.stdin.isTTY === true;
if (terminal) process.stdout.write("New password (8 characters or more): ");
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
  const name = await setPassword(password, process.argv[2]);
  console.log(
    "Password saved" +
      (name ? " for " + name : "") +
      ". Their devices are signed out.",
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
