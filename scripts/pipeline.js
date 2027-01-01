// Produces one reading. Each step saves the state, so a stopped run continues
// from the last finished step.
//
//   write -> edit -> judge -> translate + pinyin -> audit -> explain -> title -> checkReading
//
// The editor and auditor come from a different model family than the writer.
// The plot comes from plots.js.
import { dictionary } from "../language.js";
import {
  checkChinese,
  checkReading,
  checkWords,
  draftWords,
  levels,
  levelIssues,
  normalizeWords,
  noteMatches,
  restoreWords,
} from "./check.js";
import { explain } from "./meanings.js";

const text = { type: "string" };
const list = (items) => ({ type: "array", items });
const object = (properties) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const wordList = list(object({ w: text, py: text }));

export const styles = {
  chat: "A WeChat conversation. 我 is one speaker. Short messages, one per sentence object, each with a speaker.",
  dialogue:
    "A face-to-face everyday conversation between two or three people. Every line has a speaker.",
  story:
    "A short narrative about one specific event, told with concrete details. speaker is empty.",
  diary: "A personal diary entry in a casual voice. speaker is empty.",
  drama:
    "A scene from a modern TV drama. Spoken lines have a speaker. Stage directions are in （） with an empty speaker.",
  article:
    "A short magazine column or feature for ordinary Chinese readers, with a natural headline and connected paragraphs of several sentences. Use concrete everyday detail. Do not invent statistics, studies, news events or quotes from real people. speaker is empty.",
  essay:
    "A personal essay (随笔) in the first person about one small thing in the writer's own life, moving from a concrete scene to what the writer noticed. Restrained, with no moral. speaker is empty.",
  post: "A 朋友圈 post by 我 followed by comments and replies. Every line has a speaker.",
};
export const lengths = {
  short: "6 to 9 sentences",
  medium: "12 to 16 sentences",
  long: "20 to 28 sentences",
  full: "a full page of prose",
};
// Chinese characters in a full reading, by level.
const fullLength = [
  [200, 300],
  [300, 450],
  [500, 700],
  [800, 1000],
  [1000, 1500],
  [1500, 2000],
];
const countCharacters = (paragraphs) =>
  (paragraphs.flat().map((s) => s.zh).join("").match(/\p{Script=Han}/gu) ?? [])
    .length;
function describeLength(level, length) {
  if (length !== "full") return lengths[length];
  const [least, most] = fullLength[level - 1];
  return `${least} to ${most} Chinese characters in total, in connected paragraphs of 3 to 7 sentences, as in a magazine. Count before answering. Let events or ideas develop from paragraph to paragraph, and do not pad. People may speak inside a paragraph, in “ ”, but the text is mainly narration. speaker is always empty.`;
}
// Models miscount, so a full reading may be a little outside its range.
function checkLength(level, { paragraphs }) {
  const [least, most] = fullLength[level - 1];
  const n = countCharacters(paragraphs);
  if (n < least * 0.9 || n > most * 1.2)
    throw Error(
      `The text has ${n} Chinese characters and needs ${least} to ${most}`,
    );
  if (paragraphs.flat().some((s) => s.speaker))
    throw Error("speaker must be empty in every sentence");
  if (paragraphs.length < 3) throw Error("Use at least three paragraphs");
}
const nativeStandard = `Standard: a native speaker from mainland China would believe another native wrote this for natives, using simple words.
- Use what people actually say in this situation today, including natural particles (吧, 呢, 啊, 嘛), dropped subjects, and set phrases.
- Avoid translated English, textbook drills, stacked 很 + adjective, needless 我/你/他 and 的, needless linking words, neat moral endings, and lines where characters explain what both already know.
- Speech must fit the age, relationship and setting. Facts, times, places, prices and customs must be plausible and consistent.`;
const pinyinStandard = `Pinyin rules:
- Give the reading used in this sentence, as spoken in standard Mainland Putonghua. Check every character with more than one reading (还 得 地 着 了 长 行 都 觉 教 重 发 好 种 为 只 便 空 干 差).
- Lower case with tone marks. One syllable per character, separated by spaces: 银行 is "yín háng".
- Write the changed tones of 一 and 不 as spoken: yí gè, yì qǐ, bú shì, yì bǎi, yì qiān. Keep yī for dates, ordinals and the last digit of a number: 十一 is "shí yī".
- Do not mark third-tone changes: 你好 is "nǐ hǎo".
- Use the neutral tone where Mainland speakers do: 妈妈 mā ma, 朋友 péng you, 东西 (thing) dōng xi, 看看 kàn kan, 知道 zhī dào but 不知道 bù zhī dào.
- 儿 that only colours the syllable before it is the separate syllable "r": 一点儿 is "yì diǎn r". In 女儿 and 儿子 it is ér.
- Prefer the everyday Mainland reading when dictionaries differ: 卡 for a slow phone or computer is kǎ.
- Write the particle 啊 as "a", even where it is said as ya, wa or na.`;

// The words a reading may use. Above level 4 the list is too long to help.
export const vocabulary = (level) =>
  level > 4
    ? `Vocabulary and grammar: suitable for an HSK ${level} learner. Avoid rare or literary words beyond that level.`
    : `Vocabulary: write almost entirely with these HSK 1–${level} words. Use a simple title. Familiar characters do not make an advanced word easy.\n${[...levels]
        .filter(([, l]) => l <= level)
        .map(([w]) => w)
        .join(" ")}`;

const chinese = (r) =>
  JSON.stringify(
    {
      title: r.title,
      sentences: r.paragraphs
        .flat()
        .map(({ speaker, zh }, i) => ({ n: i + 1, speaker, zh })),
    },
    null,
    1,
  );
const wordText = (words) => words.map(([w, py]) => w + "(" + py + ")").join(" ");

// Agents other than the writer's family, or everyone if that leaves nobody.
export function independent(names, agents, writer) {
  const family = agents[writer]?.family;
  const others = names.filter((n) => agents[n].family !== family);
  return others.length ? others : names;
}
// Different readings start with a different agent. The rest are fallbacks.
export const rotate = (names, turn) => [
  ...names.slice(turn % names.length),
  ...names.slice(0, turn % names.length),
];

async function write(state, { ask, config }) {
  const { level, topic, plot, style, length, targets, avoid } = state.request;
  const beginner = level <= 2
    ? "初级读物：只写一个生活场景，人物不超过两位。用时间、数量或物品的变化让读者自己看出结果。每句只说一件事。对话要接得上，省去双方已经知道的信息。不要为了用简单词而删掉必要的量词、助词或动词。题目太难就改写成更简单的情景。可以用吃饭、上学、今年、你们、他们、她们、哪儿、这儿、一点儿、上面、里面。"
    : "";
  let feedback = "";
  for (let round = 1; ; round++) {
    const { name, answer } = await ask(
      rotate(config.writers, state.turn),
      `Write an original reading in simplified Mandarin for an HSK 2.0 level ${level} learner. Think and compose in Chinese.

Topic: ${topic}${plot ? `
Plot: ${plot}\nKeep its people, idea and ending, but the vocabulary comes first: change any object, action or place that the allowed words cannot say. Let the reader work out what the ending means.` : ""}
Form: ${styles[style]}
Length: ${describeLength(level, length)}

${nativeStandard}

Build it on one small, specific situation with a reason to keep reading. Do not reuse these titles or their plots: ${avoid.join("；") || "none"}
Names already used too often: 小雨, 林悦, 老周, 小林, 老李, 小王. Choose other names.

${vocabulary(level)}
${beginner}

Use at least two different words introduced at level ${level} in the body. Keep the title entirely within level, and avoid all higher-level words. Use grammar a learner at this level knows. Simplify the situation before forcing a difficult explanation. Names are only actual proper names.
Before answering, trace who did what, when and why. Check that physical actions are possible and each reply follows from the previous line. Resolve the original problem with a concrete detail. Use complete sentences, no unfinished quotations, placeholders or trailing colons.
Let the result show why the action mattered. Avoid a closing moral. If the ending depends on evidence, make clear when it was obtained and what it proves.
Practice words: ${targets.join("、")}. Use the ones that belong in this situation and ignore the rest. Never bend a sentence to fit one in.

Return title (Chinese), names (every person or place name used), and paragraphs. A paragraph is a list of {speaker, zh}. Put one sentence or one message in each zh. Use full-width punctuation. No pinyin or English.${feedback}`,
      object({
        title: text,
        names: list(text),
        paragraphs: list(list(object({ speaker: text, zh: text }))),
      }),
      (draft) => {
        draft.paragraphs = draft.paragraphs.filter((p) => p.length);
        checkChinese(draft);
        if (length === "full") checkLength(level, draft);
        return draft;
      },
    );
    const issues = levelIssues(answer, level, answer.names);
    if (!issues.length) {
      state.agents.writer = name;
      state.names = answer.names;
      state.reading = {
        ...state.reading,
        title: answer.title,
        paragraphs: answer.paragraphs,
      };
      return;
    }
    if (round === 3) throw new Rejected(issues.join(". "));
    const instruction = issues.length === 1 && issues[0].startsWith("Simplify the title")
      ? "Change only the title. Choose a short phrase from the body and copy the body unchanged."
      : "Rewrite with shorter sentences. Avoid the flagged words even if they occur in the topic.";
    feedback = "\n\n" + instruction + " " + issues.join(". ") + "\n" + chinese(answer);
  }
}
export class Rejected extends Error {}

async function edit(state, { ask, config }) {
  const { reading } = state;
  const reviewers = rotate(
    independent(config.reviewers, config.agents, state.agents.writer),
    state.turn,
  );
  for (let round = 1; round <= 4; round++) {
    const sentences = reading.paragraphs.flat();
    const checkCorrections = refuseHardOnce(state);
    const { name, answer } = await ask(
      reviewers,
      `You are a native Mandarin editor from mainland China. Read this ${reading.style} for HSK ${reading.level} learners aloud in your head.

${nativeStandard}

Report only real problems: a line a native would not say or write here, wrong word choice or measure word, wrong grammar, a line that does not follow from the one before, or an implausible detail. Simple wording is intended and is not a problem. Do not report lines that are merely one of several good options. An empty list is the right answer for a good text.

For each problem give n (0 for the title), the reason, and zh: the full corrected line, no harder than HSK ${reading.level}.
Set usable to false only if the text needs a complete rewrite.

${vocabulary(reading.level)}

${chinese(reading)}`,
      object({
        usable: { type: "boolean" },
        problems: list(object({ n: { type: "integer" }, reason: text, zh: text })),
      }),
      (review) => {
        for (const p of review.problems)
          if (p.n < 0 || p.n > sentences.length || !p.zh.trim())
            throw Error("The review names a sentence that does not exist");
        checkCorrections(review.problems);
        return review;
      },
    );
    state.agents.editor = name;
    if (!answer.usable)
      throw new Rejected(
        "Editor: " + answer.problems.map((p) => p.reason).join("; "),
      );
    const changes = answer.problems.filter(
      (p) => p.zh.trim() !== (p.n ? sentences[p.n - 1].zh : reading.title),
    );
    let applied = 0;
    for (const { n, zh, reason } of changes) {
      const fits = !tooHard(state, [{ n, zh }]).length;
      state.log.push({ step: "edit", round, by: name, n, reason, zh, applied: fits });
      if (!fits) continue;
      correct(reading, n, zh);
      applied++;
    }
    checkChinese(reading);
    if (!applied) return;
  }
  // The last corrections stay. The judges and the auditor still have to accept them.
}
// Line 0 is the title. A changed line needs a new translation and new pinyin.
function correct(reading, n, zh) {
  if (n === 0) {
    reading.title = zh.trim();
    delete reading.english;
    return;
  }
  const sentence = reading.paragraphs.flat()[n - 1];
  sentence.zh = zh.trim();
  delete sentence.en;
  delete sentence.words;
}
// The level problems that corrections would add. An existing reading has no request.
function tooHard(state, corrections) {
  if (!state.request) return [];
  const { level } = state.request;
  const next = structuredClone(state.reading);
  for (const { n, zh } of corrections) correct(next, n, zh);
  const before = levelIssues(state.reading, level, state.names);
  const after = levelIssues(next, level, state.names);
  return after.length > before.length ? after : [];
}
// Asks for easier corrections once. After that the hard ones are left out.
function refuseHardOnce(state) {
  let asked = false;
  return (corrections) => {
    if (asked) return;
    const issues = tooHard(state, corrections);
    if (!issues.length) return;
    asked = true;
    throw Error("Your corrections are too hard for the level. " + issues.join(". "));
  };
}

// One agent from each family reads the finished Chinese for the first time. The
// reading stays only if all of them would publish it.
async function judge(state, { ask, config }) {
  // An existing reading was accepted before.
  if (!state.request) return;
  const names = rotate(config.reviewers, state.turn);
  const families = [...new Set(names.map((n) => config.agents[n].family))];
  const rounds = 3;
  for (let round = 1; round <= rounds; round++) {
    const { reading } = state;
    const count = reading.paragraphs.flat().length;
    const prompt = `You choose texts for a published graded reader for adults, and you are a demanding native Mandarin editor from mainland China. You see this ${reading.style} for the first time. Read it as an ordinary reader would. Vocabulary is limited to HSK 2.0 level ${reading.level} on purpose, so plain words are fine.

publish is true only if all of these hold:
- A mainland native would say and write it this way.
- Every line follows from the last, the facts are plausible, and you never have to guess who did what.
- It is worth reading: a point, a surprise, an observation or a small human moment that the text has earned. A correct text with no point is refused. So is a contrived plot, a predictable ending, or an ending that explains itself.
problems lists only lines that a native would call wrong, not lines you would merely write differently. An empty list is normal. For each give n (0 for the title), the reason, and zh: the full corrected line without the speaker, no harder than HSK ${reading.level}. If more than three lines need changes, do not publish.
reason is one or two short English sentences with concrete evidence for the decision.

For corrections only. ${vocabulary(reading.level)}

${chinese(reading)}`;
    const verdicts = await Promise.all(
      families.map((family) =>
        ask(
          names.filter((n) => config.agents[n].family === family),
          prompt,
          object({
            reason: text,
            publish: { type: "boolean" },
            problems: list(object({ n: { type: "integer" }, reason: text, zh: text })),
          }),
          (verdict) => {
            for (const p of verdict.problems) {
              if (p.n < 0 || p.n > count)
                throw Error("The verdict names a sentence that does not exist");
              checkChinese({ title: p.zh, paragraphs: [[{ zh: p.zh.trim() }]] });
            }
            return verdict;
          },
        ),
      ),
    );
    state.agents.judges = verdicts.map((v) => v.name);
    for (const { name, answer } of verdicts)
      state.log.push({ step: "judge", round, by: name, publish: answer.publish, reason: answer.reason });
    const refusals = verdicts.filter((v) => !v.answer.publish);
    if (refusals.length)
      throw new Rejected(
        refusals.map((v) => "Judge " + v.name + ": " + v.answer.reason).join(" "),
      );
    const corrected = new Set();
    for (const { name, answer } of verdicts)
      for (const { n, zh, reason } of answer.problems) {
        const old = n ? reading.paragraphs.flat()[n - 1].zh : reading.title;
        // The first correction of a line is used. The next round checks it.
        if (corrected.has(n) || zh.trim() === old) continue;
        const applied = round < rounds && !tooHard(state, [{ n, zh }]).length;
        state.log.push({ step: "judge", round, by: name, n, reason, zh, applied });
        if (!applied) continue;
        corrected.add(n);
        correct(reading, n, zh);
      }
    if (!corrected.size) return;
  }
}

async function translate(state, { ask, config }) {
  const { reading } = state;
  const sentences = reading.paragraphs.flat();
  // Editing can remove the text a note is about.
  reading.notes = (reading.notes ?? []).filter((n) => noteMatches(n, reading));
  if (
    reading.english &&
    reading.notes.length >= 3 &&
    sentences.every((s) => s.en)
  )
    return;
  const { name, answer } = await ask(
    rotate(config.writers, state.turn),
    `Translate this Mandarin ${reading.style} for English-speaking learners. Translate every sentence separately, into the English a native speaker would use in the same situation, with the same tone and meaning. Do not add or drop information.
Where en is given it is already approved. Return it unchanged.

Use idiomatic English. Avoid invented words, literal translations of individual characters, and unsupported claims about what speakers feel. Explain how a pattern works in this sentence.
Also give 3 to 5 notes on expressions or grammar in the text that a learner would not work out from a dictionary. zh is copied exactly from the text, with …… between separate parts. en explains it in one short plain sentence.

title is ${reading.title}. Return its translation as english.
${JSON.stringify(
  sentences.map(({ speaker, zh, en }, i) => ({ n: i + 1, speaker, zh, en })),
  null,
  1,
)}`,
    object({
      english: text,
      translations: list(object({ n: { type: "integer" }, en: text })),
      notes: list(object({ zh: text, en: text })),
    }),
    (result) => {
      const byNumber = new Map(result.translations.map((t) => [t.n, t.en]));
      if (sentences.some((_, i) => !byNumber.get(i + 1)?.trim()))
        throw Error("A sentence has no translation");
      for (const note of result.notes)
        if (!noteMatches(note, reading))
          throw Error("This note does not quote the text: " + note.zh);
      return { ...result, byNumber };
    },
  );
  state.agents.translator = name;
  reading.english ||= answer.english;
  if (reading.notes.length < 3) reading.notes = answer.notes;
  sentences.forEach((s, i) => (s.en ||= answer.byNumber.get(i + 1).trim()));
}

// A long text is annotated in parts, because the local model cannot return the
// words of a whole page in one answer.
const annotateAtOnce = 28;
async function annotate(state, tools) {
  const todo = () => state.reading.paragraphs.flat().filter((s) => !s.words);
  while (todo().length)
    await annotatePart(state, tools, todo().slice(0, annotateAtOnce));
}
// Two agents read each sentence separately. If they agree, their answer is used.
// A third agent settles the rest.
async function annotatePart(state, { ask, config }, todo) {
  const { reading, names } = state;
  const sentences = reading.paragraphs.flat();
  const schema = object({
    sentences: list(object({ n: { type: "integer" }, words: wordList })),
  });
  const parse = (numbers) => (answer) => {
    const result = new Map();
    for (const { n, words } of answer.sentences)
      if (numbers.includes(n))
        result.set(
          n,
          checkWords(
            sentences[n - 1].zh,
            restoreWords(
              normalizeWords(words, names),
              draftWords(sentences[n - 1].zh),
            ),
          ),
        );
    for (const n of numbers)
      if (!result.has(n)) throw Error("Sentence " + n + " has no pinyin");
    return result;
  };
  const numbers = todo.map((s) => sentences.indexOf(s) + 1);
  const context = sentences.map((s, i) => i + 1 + ". " + s.zh).join("\n");
  const segmentation =
    "Split into words as a dictionary would list them, keep names whole, leave out punctuation, digits and Latin text, and keep every Hanzi in order.";
  const [first, ...others] = config.annotators;
  const readAll = (agentNames) =>
    ask(
      agentNames,
      `Add pinyin to this Mandarin text. A program made the draft. It often gets characters with several readings, neutral tones and word boundaries wrong, so work out each reading from the meaning.

${pinyinStandard}
${segmentation}

Text:
${context}

Return words for these sentences:
${numbers.map((n) => n + ". " + wordText(draftWords(sentences[n - 1].zh))).join("\n")}`,
      schema,
      parse(numbers),
    );
  const [a, b] = await Promise.all([
    readAll([first, ...others.slice(1)]),
    readAll(others),
  ]);
  state.agents.pinyin = [a.name, b.name];
  const disputed = [];
  for (const n of numbers) {
    const one = a.answer.get(n),
      two = b.answer.get(n);
    if (JSON.stringify(one) === JSON.stringify(two)) sentences[n - 1].words = one;
    else disputed.push(n);
  }
  if (!disputed.length) return;
  const judge = config.reviewers.filter((n) => ![a.name, b.name].includes(n));
  const { name, answer } = await ask(
    judge.length ? judge : config.reviewers,
    `Two annotators disagree about the pinyin or word boundaries of some sentences. Decide the correct answer for each. Either may be wrong, and both may be.

${pinyinStandard}
${segmentation}

Text:
${context}

Disputed:
${disputed.map((n) => `${n}. A: ${wordText(a.answer.get(n))}\n   B: ${wordText(b.answer.get(n))}`).join("\n")}`,
    schema,
    parse(disputed),
  );
  state.agents.pinyinJudge = name;
  for (const n of disputed) sentences[n - 1].words = answer.get(n);
}

async function audit(state, { ask, config }) {
  const { reading, names } = state;
  const reviewers = rotate(
    independent(config.reviewers, config.agents, state.agents.writer),
    state.turn + 1,
  );
  // A longer text has more to correct.
  const rounds = state.request?.length === "full" ? 6 : 4;
  for (let round = 1; round <= rounds; round++) {
    const sentences = reading.paragraphs.flat();
    const { name, answer } = await ask(
      reviewers,
      `You are the final checker for a published Mandarin reader, HSK ${reading.level}. Learners will copy whatever it says. Check every sentence for:
1. Chinese that a mainland native would not write or say here.
2. Pinyin that is wrong in this context, one syllable at a time.
3. English that changes, adds or drops meaning, or sounds unnatural.
4. Notes that are inaccurate, use invented English words or misleading literal glosses.
5. Broken chronology, missing context, or edits that left a reply without a reason. Check the revised text as a whole.

${pinyinStandard}
Word boundaries follow the app's dictionary. Do not report them.

Corrected Chinese must be no harder than HSK ${reading.level}. Report only definite errors, not preferences. These are not errors: another good translation, English comma style in casual lines, and the spacing of pinyin inside notes. An empty list is the right answer for a correct text.
For each error give n, the reason, serious (true if a learner would learn wrong Chinese, wrong pinyin or a wrong meaning), and the full corrected zh, en and words for that sentence. Copy the parts that are already right. words covers every Hanzi in order without punctuation.
For the title use n 0 with the corrected zh and en. For note 1 use n -1, for note 2 use n -2, and so on. Leave words empty for titles and notes.

${JSON.stringify(
  {
    title: { zh: reading.title, en: reading.english },
    sentences: sentences.map((s, i) => ({
      n: i + 1,
      speaker: s.speaker,
      zh: s.zh,
      pinyin: wordText(s.words),
      en: s.en,
    })),
    notes: reading.notes.map((note, i) => ({ n: -(i + 1), ...note })),
  },
  null,
  1,
)}`,
      object({
        errors: list(
          object({
            n: { type: "integer" },
            reason: text,
            serious: { type: "boolean" },
            zh: text,
            en: text,
            words: wordList,
          }),
        ),
      }),
      (result) => ({
        errors: result.errors.map((e) => {
          if (e.n > sentences.length || e.n < -reading.notes.length)
            throw Error("The audit names a line that does not exist");
          if (!e.zh.trim() || !e.en.trim())
            throw Error("A correction is incomplete");
          if (e.n <= 0) return e;
          const zh = e.zh.trim(),
            old = sentences[e.n - 1];
          const words = restoreWords(
            normalizeWords(e.words, names),
            zh === old.zh ? old.words : draftWords(zh),
          );
          return { ...e, zh, words: checkWords(zh, words) };
        }),
      }),
    );
    state.agents.auditor = name;
    const errors = answer.errors.filter((e) => {
      const old =
        e.n > 0
          ? sentences[e.n - 1]
          : e.n < 0
            ? reading.notes[-e.n - 1]
            : { zh: reading.title, en: reading.english };
      return (
        e.zh !== old.zh ||
        e.en !== old.en ||
        (e.n > 0 && JSON.stringify(e.words) !== JSON.stringify(old.words))
      );
    });
    let checkAgain = false;
    for (const { n, reason, serious, zh, en, words } of errors) {
      // Changed Chinese or pinyin always needs another check.
      const old = n > 0 ? sentences[n - 1] : null;
      if (
        serious ||
        (old &&
          (old.zh !== zh || JSON.stringify(old.words) !== JSON.stringify(words)))
      )
        checkAgain = true;
      state.log.push({ step: "audit", round, by: name, n, reason, zh, en });
      if (n > 0) Object.assign(sentences[n - 1], { zh, en, words });
      else if (n < 0) reading.notes[-n - 1] = { zh, en };
      else Object.assign(reading, { title: zh, english: en });
    }
    if (!checkAgain) return;
  }
  throw new Rejected(`The auditor still found errors after ${rounds} rounds`);
}

export async function explainTitles(readings, names, { ask, config, log = [] }) {
  // Otherwise the steps below would also add meanings to the text.
  for (const { title, paragraphs } of readings)
    if (paragraphs.flat().some((s) => !s.words?.every((word) => word[2])))
      throw Error("Add meanings to the text with --explain first: " + title);
  // A name has an English meaning with a capital letter. Other words that the
  // dictionary lacks are split, so that tapping one finds an entry.
  const titleNames = new Set(names);
  for (const reading of readings)
    for (const sentence of reading.paragraphs.flat())
      for (const [word, , meaning] of sentence.words)
        if (!dictionary[word] && /^\p{Lu}/u.test(meaning)) titleNames.add(word);

  // The title is the first sentence of each paragraph, and the text follows it.
  const titles = readings.map((r) => ({ speaker: "标题", zh: r.title, en: r.english }));
  const state = {
    reading: {
      title: readings.map((r) => r.title).join("；"),
      english: readings.map((r) => r.english).join("; "),
      paragraphs: readings.map((r, i) => [titles[i], ...r.paragraphs.flat()]),
    },
    names: [...titleNames], agents: {}, log,
  };
  const tools = { ask, config, save() {} };
  await annotate(state, tools);
  await explain(state, tools);
  readings.forEach((reading, i) => {
    const { words, phrases } = titles[i];
    reading.titleWords = words;
    if (phrases?.length) reading.titlePhrases = phrases;
    else delete reading.titlePhrases;
  });
  return [...new Set(Object.values(state.agents).flat())];
}

const steps = {
  write,
  edit,
  judge,
  annotate: async (state, tools) => {
    await Promise.all([translate(state, tools), annotate(state, tools)]);
  },
  audit,
  explain,
  title: async (state, tools) => {
    state.agents.title = await explainTitles([state.reading], state.names, {
      ...tools,
      log: state.log,
    });
  },
};
function checkLevel(state) {
  const issues = levelIssues(state.reading, state.request.level, state.names);
  if (issues.length) throw new Rejected(issues.join(". "));
}

// tools: {ask, config, save}. save stores the state after each step.
export async function produce(state, tools) {
  state.agents ??= {};
  state.names ??= [];
  state.log ??= [];
  state.done ??= [];
  for (const [name, step] of Object.entries(steps)) {
    if (state.done.includes(name)) continue;
    await step(state, tools);
    if (state.request && ["edit", "judge", "audit"].includes(name))
      checkLevel(state);
    state.done.push(name);
    tools.save(state);
  }
  const { paragraphs, notes, ...rest } = state.reading;
  if (state.request) checkLevel(state);
  return checkReading({
    ...rest,
    agents: state.agents,
    paragraphs: paragraphs.map((p) =>
      p.map(({ speaker, zh, en, words, phrases }) => ({
        ...(speaker ? { speaker } : {}),
        zh,
        en,
        words,
        ...(phrases?.length ? { phrases } : {}),
      })),
    ),
    notes: notes.filter((note) => noteMatches(note, state.reading)),
  });
}
