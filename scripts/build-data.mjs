#!/usr/bin/env node
/**
 * Builds the dictionary data the app loads at runtime:
 *
 *   public/data/hsk2.json   — HSK 2.0 (2012 official) word lists, levels 1–6
 *   public/data/cedict.txt  — CC-CEDICT in a compact tab-separated format
 *
 * Sources
 *   - HSK 2.0 official lists with definitions: github.com/glxxyz/hskhsk.com (MIT)
 *   - Word frequency ranks:                     github.com/drkameleon/complete-hsk-vocabulary (MIT)
 *   - CC-CEDICT (CC BY-SA 4.0) via the npm package `cedict-json`
 *   - Word counts for segmentation:             github.com/fxsjy/jieba dict.txt (MIT)
 *
 * Usage: npm run data
 *
 * The generated files are committed, so you only need to run this to refresh
 * the dictionary or to add another word-list standard (e.g. HSK 3.0).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'data');
const CEDICT_PKG = 'cedict-json@1.3.20251213';
const HSKHSK = 'https://raw.githubusercontent.com/glxxyz/hskhsk.com/main/data/lists';
const DRK = 'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/wordlists/exclusive/old';
const JIEBA = 'https://raw.githubusercontent.com/fxsjy/jieba/master/jieba/dict.txt';

/** word → corpus count from jieba's dictionary (used to pick the most likely segmentation) */
async function loadCounts() {
  const counts = new Map();
  let total = 0;
  for (const line of (await text(JIEBA)).split('\n')) {
    const [w, c] = line.split(' ');
    const n = Number(c);
    if (!w || !n) continue;
    counts.set(w, (counts.get(w) ?? 0) + n);
    total += n;
  }
  return { counts, total };
}

async function text(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
  return res.text();
}

const isHan = (s) => /^[㐀-鿿豈-﫿]+$/u.test(s);

/* ---------------------------- HSK 2.0 lists ---------------------------- */

async function buildHsk({ counts, total }) {
  const words = new Map(); // simplified -> entry
  for (let level = 1; level <= 6; level++) {
    const url = `${HSKHSK}/${encodeURIComponent(`HSK Official With Definitions 2012 L${level}.txt`)}`;
    const raw = (await text(url)).replace(/^﻿/, '');
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [simp, trad, num, marks, defs] = line.split('\t').map((s) => (s ?? '').trim());
      if (!simp || !isHan(simp)) throw new Error(`Unexpected HSK row: ${line}`);
      const nums = num.split(/,\s*/);
      const pys = marks.split(/,\s*/);
      const defGroups = (defs ?? '').split(/\s*\|\s*/);
      // When an entry has several readings (e.g. 长 cháng / zhǎng) the
      // definition groups line up with them; otherwise all groups belong to
      // the single reading.
      const readings = pys.map((py, i) => ({
        py,
        num: nums[i] ?? nums[0],
        defs:
          pys.length === defGroups.length
            ? splitDefs(defGroups[i])
            : i === 0
              ? defGroups.flatMap(splitDefs)
              : [],
      }));
      const existing = words.get(simp);
      if (existing) {
        // Same word listed again at a higher level (rare) — keep lowest level, merge readings.
        for (const r of readings) if (!existing.readings.some((e) => e.py === r.py)) existing.readings.push(r);
        continue;
      }
      words.set(simp, { simp, trad: trad === simp ? '' : trad, level, readings, freq: 0 });
    }
  }

  // Frequency ranks (lower = more common)
  for (let level = 1; level <= 6; level++) {
    const list = JSON.parse(await text(`${DRK}/${level}.json`));
    for (const e of list) {
      const w = words.get(e.simplified);
      if (w && e.frequency) w.freq = e.frequency;
    }
  }

  // Hand fixes for rows where the source lines up readings and meanings wrongly.
  const FIXUPS = {
    只: [
      { py: 'zhǐ', num: 'zhi3', defs: ['only', 'merely', 'just'] },
      { py: 'zhī', num: 'zhi1', defs: ['(measure word for birds, some animals, one of a pair)'] },
    ],
    // The 2012 lists repeat these at a higher level for a second meaning without listing its reading.
    还: [
      { py: 'hái', num: 'hai2', defs: ['still', 'yet', 'in addition', 'even'] },
      { py: 'huán', num: 'huan2', defs: ['to give back', 'to return'] },
    ],
    得: [
      { py: 'de', num: 'de5', defs: ['(complement particle)'] },
      { py: 'děi', num: 'dei3', defs: ['must', 'to have to'] },
      { py: 'dé', num: 'de2', defs: ['to obtain', 'to get'] },
    ],
  };
  for (const [simp, readings] of Object.entries(FIXUPS)) {
    const w = words.get(simp);
    if (w) w.readings = readings;
  }

  const levelCounts = {};
  for (const w of words.values()) levelCounts[w.level] = (levelCounts[w.level] ?? 0) + 1;
  const out = {
    standard: 'hsk2',
    name: 'HSK 2.0 (2012)',
    source: 'Official HSK 2012 word lists via hskhsk.com (MIT); frequency ranks via complete-hsk-vocabulary (MIT); corpus counts via jieba (MIT)',
    levels: levelCounts,
    corpusTotal: total,
    // [simplified, traditional|'' , level, frequency rank, [[pinyin, numeric, "def1; def2"], ...], corpus count]
    words: [...words.values()].map((w) => [
      w.simp,
      w.trad,
      w.level,
      w.freq,
      w.readings.map((r) => [r.py, r.num, r.defs.join('; ')]),
      counts.get(w.simp) ?? 0,
    ]),
  };
  writeFileSync(join(OUT, 'hsk2.json'), JSON.stringify(out));
  console.log('HSK 2.0 levels:', levelCounts, 'total', words.size);
}

function splitDefs(s) {
  return (s ?? '')
    .split(/;\s*/)
    .map((d) => d.trim())
    .filter(Boolean);
}

/* ------------------------------ CC-CEDICT ------------------------------ */

const VARIANT_ONLY = /^(old |archaic |ancient |Japanese |erroneous )?(variant|form) of /i;

function buildCedict({ counts }) {
  const dir = mkdtempSync(join(tmpdir(), 'cedict-'));
  try {
    execFileSync('npm', ['pack', CEDICT_PKG, '--silent'], { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] });
    execFileSync('tar', ['xzf', `${CEDICT_PKG.replace('@', '-')}.tgz`], { cwd: dir });
    const entries = JSON.parse(readFileSync(join(dir, 'package', 'cedict.json'), 'utf8'));
    let kept = 0;
    const lines = [
      '# CC-CEDICT (https://www.mdbg.net/chinese/dictionary?page=cc-cedict) — CC BY-SA 4.0',
      `# packaged from ${CEDICT_PKG}; corpus counts from jieba (MIT)`,
      '# format: simplified<TAB>traditional-if-different<TAB>pinyin<TAB>def/def/...<TAB>corpus count',
    ];
    for (const e of entries) {
      const simp = e.simplified;
      if (!isHan(simp.replace(/[·，]/g, ''))) continue; // skip entries with Latin letters/digits
      const defs = e.english.filter((d) => !VARIANT_ONLY.test(d) && !/^see [^\s]+$/i.test(d));
      if (!defs.length) continue;
      const clean = defs.map((d) => d.replace(/\t|\//g, ' ').trim());
      const count = counts.get(simp) ?? counts.get(e.traditional) ?? 0;
      lines.push([simp, e.traditional === simp ? '' : e.traditional, e.pinyin, clean.join('/'), count || ''].join('\t'));
      kept++;
    }
    writeFileSync(join(OUT, 'cedict.txt'), lines.join('\n') + '\n');
    console.log(`CC-CEDICT: kept ${kept} of ${entries.length} entries`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

mkdirSync(OUT, { recursive: true });
const corpus = await loadCounts();
await buildHsk(corpus);
buildCedict(corpus);
