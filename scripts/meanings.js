// Adds the meaning of each word in its sentence, and the meaning of phrases.
// Two agents answer separately. A further agent settles the words they disagree
// on and checks every phrase.
import { align, findPhrase } from "../language.js";
import { sensesOf } from "./check.js";

const text = { type: "string" },
  integer = { type: "integer" };
const list = (items) => ({ type: "array", items });
const object = (properties) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const sentencesAtOnce = 14;

const rules = `Rules for words:
- sense is the number of the listed dictionary sense that the word has in this sentence. Several can be close. Choose the closest. Use 0 only when none is right, or the word has no list.
- en is the meaning in this sentence for a pop-up a learner reads while reading: usually 1 to 4 words, never more than 8. Write the meaning of this word alone, not of the whole phrase. Do not list alternatives.
- Write a verb as "to buy", never "bought" or "buying", and a noun in the singular unless it is always plural.
- For a grammar word say briefly what it does here, for example "(completed action)", "(before the object)", "(question)".
- For a measure word say what it counts, for example "(measure word for books)".
- For a person's name write it in pinyin with its kind: "Xu Chuan (name)". For part of a longer name or word, give what the part means there.
Rules for phrases:
- List a phrase when a learner who knows the separate words could still misread it: a set expression, a verb with a complement or direction whose meaning is not literal, a fixed pattern of neighbouring words. Examples: 闻起来 "to smell (a certain way)", 来不及 "to not have enough time", 看上去 "to look, to seem".
- zh is copied exactly from the sentence: two or more neighbouring words from the list, without punctuation.
- Do not list ordinary combinations whose meaning is plain from the words, such as 很高兴 or 吃饭. Many sentences have none.
- Do not list two phrases that share a word. Choose the more useful one.
- en gives the meaning in this sentence in at most 10 words, with a verb as "to ...".`;

const same = (a, b) =>
  a.toLowerCase().replace(/[^a-z0-9]/g, "") ===
  b.toLowerCase().replace(/[^a-z0-9]/g, "");
const senseText = (words) =>
  [...new Set(words)]
    .map(
      (w) =>
        w + ": " + (sensesOf(w).map((s, i) => i + 1 + ") " + s).join("  ") || "no list"),
    )
    .join("\n");

function checkWord({ w, sense, en }) {
  if (sense < 0 || sense > sensesOf(w).length)
    throw Error(w + " has no sense number " + sense);
  if (!/[a-z]/i.test(en) || en.length > 80)
    throw Error("Give a short English meaning for " + w);
}
const isPhrase = (s, zh) => findPhrase(s.zh, align(s.zh, s.words), zh).length > 0;

export async function explain(state, tools) {
  const { reading } = state;
  const sentences = reading.paragraphs.flat();
  const todo = () => sentences.filter((s) => s.words.some((word) => !word[2]));
  while (todo().length) {
    await explainPart(state, tools, todo().slice(0, sentencesAtOnce));
    tools.save(state);
  }
}
async function explainPart(state, { ask, config }, part) {
  const { reading } = state;
  const context = `${reading.title} (${reading.english})
${reading.paragraphs
  .map((p) =>
    p.map((s) => (s.speaker ? s.speaker + "：" : "") + s.zh + " [" + s.en + "]").join("\n"),
  )
  .join("\n\n")}`;
  const prompt = `Explain each word of some sentences from this Mandarin text for English-speaking learners. Decide every meaning from the sentence and the story, not from how common it is.

${rules}

The whole text with its translation:
${context}

Dictionary senses:
${senseText(part.flatMap((s) => s.words.map(([w]) => w)))}

Answer for these sentences. Return every listed word once, in the same order.
${part.map((s, i) => `${i + 1}. ${s.zh}\n   words: ${s.words.map(([w, py]) => w + "(" + py + ")").join(" ")}`).join("\n")}`;
  const schema = object({
    meanings: list(
      object({
        n: integer,
        words: list(object({ w: text, sense: integer, en: text })),
        phrases: list(object({ zh: text, en: text })),
      }),
    ),
  });
  const accept = (answer) =>
    part.map((s, i) => {
      const found = answer.meanings.find((x) => x.n === i + 1);
      if (!found) throw Error("Sentence " + (i + 1) + " is missing");
      const expected = s.words.map(([w]) => w).join(" ");
      if (found.words.map(({ w }) => w).join(" ") !== expected)
        throw Error(`The words of sentence ${i + 1} must be exactly: ${expected}`);
      for (const word of found.words) {
        // Without a valid number the word is likely to go to the further agent.
        if (word.sense > sensesOf(word.w).length) word.sense = 0;
        checkWord(word);
      }
      return {
        words: found.words,
        phrases: found.phrases.filter(({ zh, en }) => en.trim() && isPhrase(s, zh)),
      };
    });
  const [first, second] = await Promise.all(
    config.explainers.map((names) => ask(names, prompt, schema, accept)),
  );

  // Collect what a further agent has to decide.
  const words = [],
    phrases = [];
  const chosen = part.map((s, i) => {
    const a = first.answer[i],
      b = second.answer[i];
    for (const zh of new Set([...a.phrases, ...b.phrases].map((x) => x.zh)))
      phrases.push({
        i,
        zh,
        offers: [a, b]
          .map((x) => x.phrases.find((phrase) => phrase.zh === zh)?.en)
          .filter(Boolean),
      });
    return a.words.map((one, at) => {
      const two = b.words[at];
      if (one.sense === two.sense && (one.sense || same(one.en, two.en))) return one;
      words.push({ i, at, w: one.w, one, two });
      return null;
    });
  });
  const used = [first.name, second.name];
  if (words.length || phrases.length) {
    const others = [...new Set(config.explainers.flat())];
    const { name, answer } = await ask(
      [...others.filter((n) => !used.includes(n)), ...others.filter((n) => used.includes(n))],
      `Two annotators explained words of this Mandarin text separately. Decide the correct answer for each word they disagree on. Either may be wrong, and both may be. Also check each phrase: set keep to false if it is not a real phrase in this sentence or its meaning is plain from its words, and correct its meaning if needed. When two kept phrases would share a word, keep only the more useful one.

${rules}

The whole text with its translation:
${context}

Dictionary senses:
${senseText(words.map(({ w }) => w))}

Words:
${words.map(({ i, at, w, one, two }, id) => `${id + 1}. ${w}, word ${at + 1} of: ${part[i].zh}\n   A: sense ${one.sense}, ${one.en}\n   B: sense ${two.sense}, ${two.en}`).join("\n") || "none"}

Phrases:
${phrases.map(({ i, zh, offers }, id) => `${id + 1}. ${zh} in: ${part[i].zh}\n   ${offers.join(" | ")}`).join("\n") || "none"}`,
      object({
        words: list(object({ id: integer, sense: integer, en: text })),
        phrases: list(object({ id: integer, keep: { type: "boolean" }, en: text })),
      }),
      (result) => {
        const decided = words.map(({ w }, i) => {
          const x = result.words.find(({ id }) => id === i + 1);
          if (!x) throw Error("Word " + (i + 1) + " is missing");
          checkWord({ ...x, w });
          return { w, sense: x.sense, en: x.en };
        });
        const kept = phrases.map((_, i) => {
          const x = result.phrases.find(({ id }) => id === i + 1);
          if (!x) throw Error("Phrase " + (i + 1) + " is missing");
          if (x.keep && !x.en.trim()) throw Error("Phrase " + (i + 1) + " has no meaning");
          return x;
        });
        return { decided, kept };
      },
    );
    used.push(name);
    words.forEach(({ i, at, w, one, two }, id) => {
      chosen[i][at] = answer.decided[id];
      state.log.push({ step: "explain", by: name, zh: part[i].zh, w, one, two, chosen: answer.decided[id] });
    });
    phrases.forEach((x, id) => (x.result = answer.kept[id]));
  }
  part.forEach((s, i) => {
    s.words = s.words.map(([w, py], at) => {
      const { sense, en } = chosen[i][at];
      return [w, py, en.trim(), ...(sense ? [sensesOf(w)[sense - 1]] : [])];
    });
    s.phrases = phrases
      .filter((x) => x.i === i && x.result.keep)
      .map((x) => [x.zh, x.result.en.trim()]);
  });
  state.agents.meanings = [...new Set([...(state.agents.meanings ?? []), ...used])];
}
