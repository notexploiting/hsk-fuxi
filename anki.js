import { dictionary } from "./language.js";

// Rows of a tab-separated file. A quoted cell can hold tabs, line breaks and
// doubled quotes.
function readRows(text) {
  const rows = [];
  let row = [];
  const cells = /(?:"((?:[^"]|"")*)"|([^\t\r\n]*))(\t|\r?\n|$)/gy;
  while (cells.lastIndex < text.length) {
    const cell = cells.exec(text);
    if (!cell) throw Error("Choose a text file exported from Anki");
    row.push(cell[1]?.replaceAll('""', '"') ?? cell[2]);
    if (cell[3] !== "\t") {
      rows.push(row);
      row = [];
    }
  }
  if (row.length) rows.push(row);
  return rows;
}
const plain = (cell) =>
  cell
    .replace(/<[^>]*>/g, "")
    .replaceAll("&nbsp;", " ")
    .trim();
const isWord = (cell) => Object.hasOwn(dictionary, plain(cell));

// The words in a "Notes in Plain Text" export. Anki names only the columns that
// are not fields, such as the deck. Of the others, use the one with the most
// dictionary words. Each note type has its own columns. Notes of a type without
// any dictionary words are skipped.
export function wordsFromAnki(text) {
  text = text.replace(/^\uFEFF/, "");
  const headers = text.match(/^(?:#.*(?:\r?\n|$))*/)[0];
  const typeColumn = Number(headers.match(/^#notetype column:(\d+)/m)?.[1] ?? 0) - 1;
  const named = new Set(
    [...headers.matchAll(/^#(?:notetype|deck|tags|guid) column:(\d+)/gm)].map(
      (m) => m[1] - 1,
    ),
  );
  const noteTypes = Map.groupBy(
    readRows(text.slice(headers.length)),
    (row) => row[typeColumn],
  );
  const words = new Set(),
    missing = new Set();
  let skipped = 0;
  for (const rows of noteTypes.values()) {
    const matches = [];
    for (const row of rows)
      row.forEach(
        (cell, i) =>
          (matches[i] = (matches[i] ?? 0) + (!named.has(i) && isWord(cell))),
      );
    const best = Math.max(...matches);
    if (!best) {
      skipped += rows.length;
      continue;
    }
    const column = matches.indexOf(best);
    for (const row of rows) {
      const word = plain(row[column] ?? "");
      if (word) (isWord(word) ? words : missing).add(word);
    }
  }
  return { words: [...words], missing: [...missing], skipped };
}

const escape = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replace(/\s+/g, " ");
// Two columns fit Anki's Basic note type, so the file needs no setup.
export function ankiFile(saved) {
  const lines = saved.map(
    (x) =>
      escape(x.w) +
      "\t" +
      [x.py, x.en, x.zh, x.translation].filter(Boolean).map(escape).join("<br>"),
  );
  return (
    ["#separator:tab", "#html:true", "#notetype:Basic", "#tags:luludu", ...lines].join(
      "\n",
    ) + "\n"
  );
}
