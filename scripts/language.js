import { tokenize, membership, editions } from "../language.js";
import { readFileSync, writeFileSync } from "node:fs";
const levels = membership(editions["2.0"]),
  labels = {};
for (const line of readFileSync("data/interface.txt", "utf8")
  .trim()
  .split("\n")) {
  const [en, zh] = line.split("|");
  const min = Math.max(
    1,
    ...tokenize(zh)
      .filter((x) => x.word)
      .map((x) => levels.get(x.w) ?? 7),
  );
  labels[en] = [zh, min];
}
writeFileSync(
  "public/lang.js",
  "export const strings=" + JSON.stringify(labels, null, 2) + ";\n",
);
