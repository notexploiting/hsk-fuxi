import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkMeanings,
  checkReading,
  checkWords,
  format,
  normalizeWords,
  restoreWords,
  wordsAboveLevel,
  levelIssues,
} from "../scripts/check.js";
import { createAsk } from "../scripts/agents.js";
import { explainTitles, produce, Rejected } from "../scripts/pipeline.js";
import { choosePlots } from "../scripts/plots.js";

const agents = {
  claude: { kind: "fake", family: "claude" },
  codex: { kind: "fake", family: "gpt" },
  local: { kind: "fake", family: "qwen" },
};
const config = {
  agents,
  writers: ["claude", "codex"],
  reviewers: ["codex", "claude"],
  annotators: ["local", "codex", "claude"],
  explainers: [["claude"], ["codex"]],
};
const words = (...pairs) => pairs.map(([w, py]) => ({ w, py }));
const right = words(["我", "wǒ"], ["还", "huán"], ["了", "le"], ["钱", "qián"]);
const wrong = words(["我", "wǒ"], ["还", "hái"], ["了", "le"], ["钱", "qián"]);
const newState = () => ({
  turn: 0,
  reading: { id: "hsk2-test", level: 2, style: "story", topic: "钱" },
  request: {
    level: 2,
    topic: "钱",
    style: "story",
    length: "short",
    targets: [],
    avoid: [],
  },
});
// Gives every listed word its first sense.
const explainAll = (prompt) =>
  [...prompt.split("Answer for these sentences.")[1].matchAll(/^(\d+)\. .*\n   words: (.*)$/gm)].map(
    ([, n, listed]) => ({
      n: +n,
      words: listed
        .split(") ")
        .map((x) => ({ w: x.split("(")[0], sense: 1, en: "meaning" })),
      phrases: [],
    }),
  );
// Answers each step by recognising its schema.
function fakeAgent(overrides = {}, getTitle = () => "还钱") {
  const calls = [];
  const titleCalls = [];
  const run = async (agent, prompt, schema) => {
    const name = Object.keys(agents).find((n) => agents[n] === agent);
    const key = Object.keys(schema.properties)[0];
    const title = getTitle();
    if (prompt.split("\n").includes("1. " + title)) {
      if (key === "sentences") {
        titleCalls.push([key, name]);
        const draft = prompt.split("Return words for these sentences:\n")[1];
        return {
          sentences: [...draft.matchAll(/^(\d+)\. (.*)$/gm)].map(
            ([, n, listed]) => ({
              n: +n,
              words: [...listed.matchAll(/([^ ]+)\(([^)]+)\)/g)]
                .map(([, w, py]) => ({ w, py })),
            }),
          ),
        };
      }
      if (key === "meanings") return { meanings: explainAll(prompt) };
    }
    if (key === "corrections" &&
        prompt.endsWith("Sentences covered by these glosses, in order:\n" + title))
      return { corrections: [] };
    calls.push([key, name]);
    if (overrides[key]) return overrides[key](name, prompt);
    if (key === "meanings") return { meanings: explainAll(prompt) };
    return {
      title: {
        title: "还钱",
        names: [],
        paragraphs: [[{ speaker: "", zh: "我还了钱。" }]],
      },
      usable: { usable: true, problems: [] },
      reason: { reason: "Good", publish: true, problems: [] },
      english: {
        english: "Paying it back",
        translations: [{ n: 1, en: "I paid the money back." }],
        notes: [{ zh: "还", en: "huán, to give back" }],
      },
      sentences: { sentences: [{ n: 1, words: right }] },
      errors: { errors: [] },
    }[key];
  };
  return { calls, titleCalls, ask: createAsk(agents, () => {}, { fake: run }) };
}
const produceWith = (overrides, state = newState()) => {
  const { calls, ask } = fakeAgent(overrides, () => state.reading.title);
  return { calls, result: produce(state, { ask, config, save() {} }) };
};

function readingWithTitleWords() {
  return {
    id: "hsk2-test",
    level: 2,
    title: "还钱",
    english: "Paying it back",
    titleWords: [["还", "huán", "to give back"], ["钱", "qián", "money"]],
    paragraphs: [[{
      zh: "还钱。",
      en: "Pay it back.",
      words: [["还", "huán", "to give back"], ["钱", "qián", "money"]],
    }]],
    notes: [],
  };
}

test("a finished reading has the words of its title", async () => {
  const reading = await produceWith().result;
  assert.deepEqual(reading.titleWords.map(([w, py]) => [w, py]), [
    ["还", "huán"], ["钱", "qián"],
  ]);
  assert.ok(reading.titleWords.every(([, , meaning]) => meaning));
  assert.ok(reading.agents.title.length);
});
test("title words must match the title", () => {
  const reading = readingWithTitleWords();
  checkReading(reading);
  assert.throws(() => checkReading({ ...reading, title: "蛋糕" }), /do not match/);
  assert.throws(() => checkReading({
    ...reading,
    titleWords: [reading.titleWords[0], ["钱", "qián"]],
  }), /no meaning/);
  assert.throws(() => checkReading({
    ...reading,
    titlePhrases: [["钱还", "pay back"]],
  }), /phrase/);
});

test("a reading must have title words", () => {
  const reading = readingWithTitleWords();
  delete reading.titleWords;
  assert.throws(() => checkReading(reading), { message: "The title has no words" });
  assert.throws(() => checkReading({ ...reading, titleWords: [] }), {
    message: "The title has no words",
  });
});
test("titles are prepared together", async () => {
  const first = readingWithTitleWords();
  first.titlePhrases = [["还钱", "to pay back"]];
  const second = {
    title: "小林还钱",
    english: "Xiaolin pays it back",
    paragraphs: [[{
      zh: "小林还钱。",
      en: "Xiaolin pays it back.",
      words: [["小林", "xiǎo lín", "Xiaolin (name)"], ...first.titleWords],
    }]],
  };
  const readings = [first, second];
  const paragraphs = structuredClone(readings.map((r) => r.paragraphs));
  const { ask, calls, titleCalls } = fakeAgent({}, () => first.title);
  const used = await explainTitles(readings, [], { ask, config });
  assert.deepEqual(first.titleWords.map(([w, py]) => [w, py]), [
    ["还", "huán"], ["钱", "qián"],
  ]);
  assert.deepEqual(second.titleWords.map(([w, py]) => [w, py]), [
    ["小林", "xiǎo lín"], ["还", "huán"], ["钱", "qián"],
  ]);
  assert.ok(readings.every((r) => r.titleWords.every(([, , meaning]) => meaning)));
  assert.ok(!("titlePhrases" in first));
  assert.deepEqual(readings.map((r) => r.paragraphs), paragraphs);
  assert.deepEqual(titleCalls, [["sentences", "local"], ["sentences", "codex"]]);
  assert.deepEqual(calls, []);
  assert.deepEqual(used, ["local", "codex", "claude"]);
});
test("a settled title meaning is in the log", async () => {
  const reading = readingWithTitleWords();
  const fake = fakeAgent({}, () => reading.title);
  const ask = async (names, prompt, schema, accept) => {
    if (schema.properties.words)
      return {
        name: "claude",
        answer: accept({ words: [{ id: 1, sense: 0, en: "to repay" }], phrases: [] }),
      };
    const result = await fake.ask(names, prompt, schema, accept);
    if (schema.properties.meanings && result.name === "codex")
      result.answer[0].words[0].en = "still";
    return result;
  };
  const log = [];
  await explainTitles([reading], [], { ask, config, log });
  assert.equal(reading.titleWords[0][2], "to repay");
  assert.deepEqual(log.map(({ step, zh, w }) => [step, zh, w]), [
    ["explain", reading.title, "还"],
  ]);
});
test("a title is not prepared before its text has meanings", async () => {
  const reading = readingWithTitleWords();
  for (const s of reading.paragraphs.flat())
    s.words = s.words.map(([w, py]) => [w, py]);
  const before = structuredClone(reading);
  const { ask, titleCalls } = fakeAgent({}, () => reading.title);
  await assert.rejects(explainTitles([reading], [], { ask, config }), /--explain/);
  assert.deepEqual(reading, before);
  assert.deepEqual(titleCalls, []);
});
test("a title keeps names whole and splits other words the dictionary lacks", async () => {
  const reading = {
    title: "小林的泳衣",
    english: "Xiaolin's swimsuit",
    paragraphs: [[{
      zh: "小林，泳衣！",
      en: "Xiaolin, the swimsuit!",
      words: [["小林", "xiǎo lín", "Xiaolin (name)"], ["泳衣", "yǒng yī", "swimsuit"]],
    }]],
  };
  const { ask } = fakeAgent({}, () => reading.title);
  await explainTitles([reading], [], { ask, config });
  assert.deepEqual(reading.titleWords.map(([w]) => w), ["小林", "的", "泳", "衣"]);
});
test("title words take one line in a file", () => {
  const reading = readingWithTitleWords();
  reading.titlePhrases = [["还钱", "to pay back"]];
  const formatted = format(reading);
  assert.ok(formatted.includes('\n  "titleWords": [['));
  assert.ok(formatted.includes('\n  "titlePhrases": [["还钱","to pay back"]],\n  "paragraphs": ['));
  assert.deepEqual(JSON.parse(formatted), reading);
});

test("title batches run concurrently and save a running batch after another fails", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "luludu-title-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "data/library"), { recursive: true });
  mkdirSync(join(dir, "scripts"));
  writeFileSync(join(dir, "scripts/agents.json"), JSON.stringify(config));
  writeFileSync(join(dir, "scripts/topics.txt"), "钱\n");

  const { titleWords, ...reading } = readingWithTitleWords();
  const ids = Array.from({ length: 21 }, (_, i) => "reading-" + (i + 10));
  for (const id of ids)
    writeFileSync(join(dir, "data/library", id + ".json"), format({ ...reading, id }));

  // The real CLI reads and writes the fixtures. Only batch preparation is stubbed.
  const batchStub = `
    export { independent, lengths, produce, Rejected, rotate, styles, vocabulary }
      from ${JSON.stringify(new URL("../scripts/pipeline.js", import.meta.url).href)};
    const concurrent = Promise.withResolvers();
    export async function explainTitles(batch) {
      console.log("started " + batch.map((r) => r.id).join(","));
      if (batch[0].id === "reading-20") {
        setImmediate(concurrent.resolve);
        throw Error("failed on purpose");
      }
      await concurrent.promise;
      for (const reading of batch) reading.titleWords = ${JSON.stringify(titleWords)};
      return ["fake"];
    }
  `;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { registerHooks } from "node:module";
    registerHooks({ resolve(specifier, context, nextResolve) {
      if (specifier === "./pipeline.js" && context.parentURL.endsWith("/generate.js"))
        return { shortCircuit: true, url: ${JSON.stringify("data:text/javascript," + encodeURIComponent(batchStub))} };
      return nextResolve(specifier, context);
    } });
    process.argv.push("--titles", "all", "--jobs", "2");
    await import(${JSON.stringify(new URL("../scripts/generate.js", import.meta.url).href)});
  `], { cwd: dir, encoding: "utf8" });

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /reading-20.*failed on purpose/);
  assert.deepEqual(result.stdout.match(/^started .*$/gm), [
    "started " + ids.slice(0, 10).join(","),
    "started " + ids.slice(10, 20).join(","),
  ]);
  for (const [i, id] of ids.entries()) {
    const saved = JSON.parse(readFileSync(join(dir, "data/library", id + ".json")));
    assert.deepEqual(saved.titleWords, i < 10 ? titleWords : undefined, id);
  }
});

test("every library file passes the checks and has a unique ID", () => {
  const files = readdirSync("data/library");
  assert.ok(files.length >= 30);
  for (const file of files) {
    const text = readFileSync("data/library/" + file, "utf8");
    const reading = JSON.parse(text);
    assert.ok(reading.titleWords?.[0]?.[2], file + " has no title words");
    checkReading(reading);
    // Without this the lookup falls back to the first dictionary senses.
    assert.ok(reading.paragraphs[0][0].words[0][2], file + " has no meanings");
    assert.equal(reading.id + ".json", file);
    assert.equal(format(reading), text);
  }
});
test("pinyin checks accept spoken forms and reject impossible syllables", () => {
  checkWords("一点儿也不是。", [
    ["一点儿", "yì diǎn r"],
    ["也", "yě"],
    ["不", "bú"],
    ["是", "shì"],
  ]);
  assert.throws(() => checkWords("银行", [["银行", "yín hé"]]), /not read/);
  assert.throws(() => checkWords("银行", [["银行", "yínháng"]]), /syllable/);
  assert.throws(() => checkWords("我还钱", [["我", "wǒ"]]), /do not match/);
  assert.deepEqual(normalizeWords(words(["吃完饭", "Chī wán fàn"])), [
    ["吃", "chī"],
    ["完", "wán"],
    ["饭", "fàn"],
  ]);
});
test("a sentence returned one character at a time gets its words back", () => {
  const split = [
    ["所", "suǒ"],
    ["以", "yǐ"],
    ["来", "lái"],
  ];
  const whole = [
    ["所以", "suǒ yǐ"],
    ["来", "lái"],
  ];
  assert.deepEqual(restoreWords(split, whole), whole);
  assert.deepEqual(restoreWords(whole, split), whole);
});
test("the level check allows exact proper names and familiar unlisted verbs", () => {
  const sentences = [{ zh: "小林说他喜欢经济。" }];
  assert.deepEqual(wordsAboveLevel(sentences, 1, ["小林"]).above, ["经济"]);
});
test("common beginner forms do not grant target credit or exempt harder pronouns", () => {
  const text = [{ zh: "今年他们和你们上学，她们吃饭。" }];
  assert.deepEqual(wordsAboveLevel(text, 1).above, []);
  assert.deepEqual(wordsAboveLevel([{ zh: "它们" }], 1).above, ["它们"]);
  assert.deepEqual(wordsAboveLevel([{ zh: "它们" }], 2).above, []);
  assert.deepEqual(wordsAboveLevel([{ zh: "你去哪儿？这儿有一点儿水。" }], 1).above, []);
  assert.deepEqual(wordsAboveLevel([{ zh: "外面这么热。" }], 2).above, ["这么"]);
  const body = Array(6).fill({ zh: "他们吃饭。" });
  assert.match(levelIssues({ title: "吃饭", paragraphs: [body] }, 1)[0], /two different/);
});
test("higher-level entries cannot hide behind familiar characters or names", () => {
  const text = [{ zh: "一样。" }];
  assert.deepEqual(wordsAboveLevel(text, 2, ["一样"]).above, ["一样"]);
  assert.deepEqual(wordsAboveLevel(text, 3).above, []);
  assert.deepEqual(wordsAboveLevel([{ zh: "小林" }], 1, ["小林同学"]).above, ["小林"]);
  // Names that the tokenizer splits are not hard words.
  assert.deepEqual(wordsAboveLevel([{ zh: "我在西安和方梅喝茶。" }], 1, ["西安", "方梅"]).above, []);
});
test("titles, repeated difficult words and too-easy readings are checked separately", () => {
  const line = (zh) => ({ zh });
  const reading = { title: "位置", paragraphs: [Array(7).fill(line("我还了钱。"))] };
  assert.equal(levelIssues(reading, 2).length, 2);
  reading.title = "还钱";
  reading.paragraphs[0][0] = line("我也还了钱。");
  assert.deepEqual(levelIssues(reading, 2), []);
  reading.paragraphs[0][1] = line("位置，位置。");
  assert.match(levelIssues(reading, 2)[0], /位置/);
});
test("the 5% limit also bounds the number of distinct unfamiliar words", () => {
  const issues = (zh) => levelIssues({ title: "我", paragraphs: [[{ zh }]] }, 2);
  const known = "我，".repeat(38);
  assert.deepEqual(issues(known + "位置，位置。"), []);
  assert.match(issues(known + "位置，经济。")[0], /位置 经济/);
  assert.deepEqual(issues(known + "我，位置，经济。"), []);
});
test("an editor is asked once for an easier correction, and a hard one is left out", async () => {
  let edits = 0;
  const { result, calls } = produceWith({
    usable: () => ({
      usable: true,
      problems: edits++ < 2 ? [{ n: 0, zh: "位置", reason: "title" }] : [],
    }),
  });
  assert.equal((await result).title, "还钱");
  assert.equal(calls.filter(([key]) => key === "usable").length, 2);
});
test("a word meaning two agents disagree on goes to a third, and phrases are checked", async () => {
  const state = newState();
  state.done = ["write", "edit", "judge", "annotate", "audit"];
  // An existing reading has no request.
  delete state.request;
  state.agents = { writer: "claude" };
  Object.assign(state.reading, {
    title: "蛋糕",
    english: "Cake",
    notes: [],
    paragraphs: [
      [
        {
          zh: "闻起来很香。",
          en: "It smells great.",
          words: [["闻", "wén"], ["起来", "qǐ lai"], ["很", "hěn"], ["香", "xiāng"]],
        },
      ],
    ],
  });
  const answer = (smell, phrases) => ({
    meanings: [
      {
        n: 1,
        words: [
          { w: "闻", sense: smell, en: smell === 7 ? "to smell" : "news" },
          { w: "起来", sense: 0, en: "seems" },
          { w: "很", sense: 1, en: "very" },
          { w: "香", sense: 1, en: "fragrant" },
        ],
        phrases,
      },
    ],
  });
  let judged;
  const { calls, result } = produceWith(
    {
      meanings: (name) =>
        name === "claude"
          ? answer(7, [{ zh: "闻起来", en: "smells" }])
          : answer(2, [{ zh: "很香", en: "very fragrant" }]),
      words: (name, prompt) => {
        judged = prompt;
        return {
          words: [{ id: 1, sense: 7, en: "to smell" }],
          phrases: [
            { id: 1, keep: true, en: "smells (a certain way)" },
            { id: 2, keep: false, en: "" },
          ],
        };
      },
    },
    state,
  );
  const [s] = (await result).paragraphs[0];
  assert.deepEqual(s.words[0], ["闻", "wén", "to smell", "to smell"]);
  assert.deepEqual(s.words[1], ["起来", "qǐ lai", "seems"]);
  assert.deepEqual(s.phrases, [["闻起来", "smells (a certain way)"]]);
  assert.match(judged, /A: sense 7, to smell\n   B: sense 2, news/);
  assert.equal(calls.filter(([key]) => key === "words").length, 1);
});
test("meanings must be complete and use senses from the dictionary", () => {
  const check = (words, phrases) => () => checkMeanings({ zh: "很香", words, phrases });
  const very = ["很", "hěn", "very", "very"];
  check([very, ["香", "xiāng", "fragrant", "fragrant"]], [["很香", "x"]])();
  assert.throws(check([very, ["香", "xiāng"]]), /no meaning/);
  assert.throws(check([very, ["香", "xiāng", "news", "news"]]), /no such sense/);
  assert.throws(check([very, ["香", "xiāng", "fragrant"]], [["香很", "x"]]), /phrase/);
});
test("a disputed pinyin reading goes to a third agent", async () => {
  const { calls, result } = produceWith({
    sentences: (name) => ({
      sentences: [{ n: 1, words: name === "local" ? wrong : right }],
    }),
  });
  const reading = await result;
  assert.deepEqual(reading.paragraphs[0][0].words[1].slice(0, 2), ["还", "huán"]);
  assert.deepEqual(
    calls.filter(([key]) => key === "sentences").map(([, name]) => name),
    ["local", "codex", "claude"],
  );
  assert.equal(reading.agents.writer, "claude");
  assert.equal(reading.agents.editor, "codex");
  assert.equal(reading.agents.auditor, "codex");
});
test("the auditor's correction is applied and checked again", async () => {
  let audits = 0;
  const { result } = produceWith({
    sentences: () => ({ sentences: [{ n: 1, words: wrong }] }),
    errors: () => ({
      errors:
        audits++ === 0
          ? [
              {
                n: 1,
                reason: "还 means return",
                serious: false,
                zh: "我还了钱。",
                en: "I paid the money back.",
                words: right,
              },
            ]
          : [],
    }),
  });
  assert.deepEqual((await result).paragraphs[0][0].words[1].slice(0, 2), ["还", "huán"]);
  assert.equal(audits, 2);
});
test("an edited line loses its old translation and pinyin", async () => {
  const state = newState();
  state.done = ["write"];
  state.agents = { writer: "claude" };
  Object.assign(state.reading, {
    title: "还钱",
    english: "Paying it back",
    paragraphs: [[{ zh: "我归还了钱。", en: "Old line" }]],
    notes: [{ zh: "还", en: "to give back" }],
  });
  let edits = 0;
  const { result } = produceWith(
    {
      usable: () => ({
        usable: true,
        problems:
          edits++ === 0 ? [{ n: 1, reason: "stiff", zh: "我还了钱。" }] : [],
      }),
    },
    state,
  );
  const reading = await result;
  assert.equal(reading.paragraphs[0][0].en, "I paid the money back.");
  assert.equal(reading.english, "Paying it back");
});
test("a full reading must have the length for its level and no speakers", async () => {
  const page = (n, speaker = "") => ({
    title: "还钱",
    names: [],
    paragraphs: [0, 1, 2].map(() =>
      Array.from({ length: n }, () => ({ speaker, zh: "我也还了钱。" })),
    ),
  });
  const answers = [page(5), page(30, "我"), page(30)];
  let writes = 0;
  const state = newState();
  state.request.length = "full";
  const parts = [];
  const { result } = produceWith(
    {
      title: () => answers[Math.min(writes++, 2)],
      english: () => ({
        english: "Paying it back",
        translations: Array.from({ length: 90 }, (_, i) => ({ n: i + 1, en: "I paid." })),
        notes: [{ zh: "还", en: "to give back" }],
      }),
      sentences: (name, prompt) => {
        const wanted = prompt
          .split("Return words for these sentences:\n")[1]
          .split("\n")
          .map((line) => parseInt(line));
        parts.push(wanted.length);
        return { sentences: wanted.map((n) => ({ n, words: [right[0], { w: "也", py: "yě" }, ...right.slice(1)] })) };
      },
    },
    state,
  );
  const reading = await result;
  assert.equal(writes, 3);
  assert.equal(reading.paragraphs.flat().length, 90);
  assert.ok(reading.paragraphs.flat().every((s) => s.words.length));
  assert.ok(Math.max(...parts) <= 28);
});
test("a reading stays only if a judge from each family would publish it", async () => {
  const { calls, result } = produceWith({
    reason: (name) => ({ reason: "No point", publish: name === "claude", problems: [] }),
  });
  await assert.rejects(result, /Judge codex: No point/);
  assert.deepEqual(
    calls.filter(([key]) => key === "reason").map(([, name]) => name).sort(),
    ["claude", "codex"],
  );
  assert.ok(!calls.some(([key]) => key === "english"));
});
test("a judge's correction is read again, unless it is too hard for the level", async () => {
  const prompts = [];
  const state = newState();
  const { result } = produceWith(
    {
      title: () => ({ title: "钱", names: [], paragraphs: [[{ speaker: "", zh: "我还钱。" }]] }),
      reason: (name, prompt) => {
        prompts.push(prompt);
        const problems =
          prompts.length > 2
            ? []
            : name === "codex"
              ? [{ n: 1, reason: "stiff", zh: "我还了钱。" }]
              : [{ n: 0, reason: "vague", zh: "经济" }];
        return { reason: "Good", publish: true, problems };
      },
    },
    state,
  );
  const reading = await result;
  assert.equal(reading.title, "钱");
  assert.equal(reading.paragraphs[0][0].zh, "我还了钱。");
  assert.equal(prompts.length, 4);
  assert.match(prompts[3], /我还了钱。/);
  assert.deepEqual(reading.agents.judges, ["codex", "claude"]);
});
test("plots are picked by the other family and refused ones are suggested again", async () => {
  const states = [0, 1].map((turn) => ({ ...newState(), turn }));
  const seen = [];
  let refusals = 0;
  const { ask } = fakeAgent({
    readings: (name, prompt) => {
      const picking = prompt.startsWith("You are the editor");
      seen.push([picking ? "pick" : "suggest", name]);
      if (!picking) return { readings: [{ n: 1, plots: ["一", "二", "三"] }] };
      const refuse = name === "codex" && !refusals++;
      return {
        readings: [
          { n: 1, pick: refuse ? 0 : 2, reason: "dull", plot: refuse ? "" : name + "的情节" },
        ],
      };
    },
  });
  await choosePlots(states, [], { ask, config });
  assert.deepEqual(states.map((s) => s.request.plot), ["codex的情节", "claude的情节"]);
  assert.deepEqual(seen, [
    ["suggest", "claude"],
    ["suggest", "codex"],
    ["pick", "codex"],
    ["pick", "claude"],
    ["suggest", "claude"],
    ["pick", "codex"],
  ]);
  assert.ok(!("refused" in states[0]));
});
test("unusable text is rejected and a finished step is not repeated", async () => {
  await assert.rejects(
    produceWith({ usable: () => ({ usable: false, problems: [] }) }).result,
    Rejected,
  );
  const state = newState();
  await assert.rejects(
    produceWith(
      {
        errors: () => {
          throw Error("offline");
        },
      },
      state,
    ).result,
    /No agent/,
  );
  assert.deepEqual(state.done, ["write", "edit", "judge", "annotate"]);
});
test("a note about removed text is dropped", async () => {
  const state = newState();
  state.done = ["write"];
  state.agents = { writer: "claude" };
  Object.assign(state.reading, {
    title: "还钱",
    english: "Paying it back",
    paragraphs: [[{ zh: "我还了钱。", en: "I paid the money back." }]],
    notes: [
      { zh: "认识你很高兴", en: "Nice to meet you" },
      { zh: "还……钱", en: "to pay back money" },
    ],
  });
  const { result } = produceWith({}, state);
  assert.deepEqual(
    (await result).notes.map((n) => n.zh),
    ["还"],
  );
});
test("a refused answer is retried with the reason", async () => {
  const prompts = [];
  const run = {
    fake: async (agent, prompt) => {
      prompts.push(prompt);
      return prompts.length;
    },
  };
  const { answer } = await createAsk(agents, () => {}, run)(
    ["local"],
    "Question",
    {},
    (n) => {
      if (n === 1) throw Error("Sentence 3 is missing");
      return n;
    },
  );
  assert.equal(answer, 2);
  assert.match(prompts[1], /Sentence 3 is missing/);
});
test("another agent takes over when one fails", async () => {
  const run = {
    fake: async (agent) => {
      if (agent === agents.codex) throw Error("usage limit");
      return { ok: true };
    },
  };
  const { name } = await createAsk(agents, () => {}, run)(
    ["codex", "claude"],
    "",
    {},
  );
  assert.equal(name, "claude");
});

test("context review fixes a shared wrong sense and rejects mismatched word ids", async () => {
  const state = newState();
  delete state.request;
  state.done = ["write", "edit", "judge", "annotate", "audit"];
  Object.assign(state.reading, {
    title: "周日", english: "Sunday", notes: [],
    paragraphs: [[{ zh: "周日。", en: "Sunday.", words: [["周", "zhōu"], ["日", "rì"]] }]],
  });
  let reviews = 0;
  const { ask } = fakeAgent({
    meanings: () => ({ meanings: [{ n: 1, words: [
      { w: "周", sense: 0, en: "week" }, { w: "日", sense: 1, en: "date" },
    ], phrases: [] }] }),
    corrections: (name, prompt) => {
      assert.match(prompt, /周日。/);
      assert.match(prompt, /2\. 日 = date/);
      return { corrections: [{
      id: 1, w: "周", en: "circle", reason: "Wrong proposal",
    }, {
      id: ++reviews, w: "日", en: "Sunday", reason: "Part of 周日",
    }] };
    },
    approved: () => ({ approved: [2] }),
  }, () => state.reading.title);
  const reading = await produce(state, { ask, config: { ...config, glossReviewers: ["local", "codex"] }, save() {} });
  assert.equal(reviews, 2);
  assert.deepEqual(reading.paragraphs[0][0].words[0], ["周", "zhōu", "week"]);
  assert.equal(state.log.at(-2).applied, false);
  assert.deepEqual(reading.paragraphs[0][0].words[1], ["日", "rì", "Sunday"]);
  assert.equal(state.log.at(-1).before, "date");
});
