// Chooses the plots before anything is written. Correcting sentences cannot save
// a story that goes nowhere, so this happens first and for all new readings
// together, which keeps them different from each other.
//
// The family that will write a reading suggests three plots. Another family
// picks one. If none is good enough, the writer's family suggests three more.
import { independent, lengths, rotate, styles, vocabulary } from "./pipeline.js";

const text = { type: "string" },
  integer = { type: "integer" };
const list = (items) => ({ type: "array", items });
const object = (properties) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const suggestions = 3,
  rounds = 3,
  readingsAtOnce = 5;

const standard = `A good plot:
- Is one small thing that really happens to ordinary people in mainland China today, with a particular person, place and object.
- Has someone who wants something, and something in the way. What happens next follows from what they do.
- Ends on something concrete that a reader would smile at, recognise or think about, and that could not be guessed from the first line or from the middle.
- Stops there. The last line does not explain the point, add up the numbers or repeat what the reader already knows.
- For an article or essay, has a specific observation that most readers have not put into words, shown through scenes. For a chat or a post, has people whose relationship shows in how they talk.
- Can be told in the given length with the vocabulary of the given HSK level.
Overused, so avoid them: a misheard word; the wrong door, bag, phone or number; the lost thing was in a pocket all along; two people secretly did the same thing for each other; the one who gave the advice breaks it too; an old person turns out to be better at it; a child says something wise; a stranger's hidden kindness; a lesson at the end.`;

// The first and last sentences are enough to recognise a plot.
const summary = ({ level, title, paragraphs }) => {
  const sentences = paragraphs.flat();
  return `HSK ${level} ${title}: ${sentences[0].zh} … ${sentences.at(-1).zh}`;
};
// Beginner plots need the word list: 搬花 cannot be told with 150 words.
const beginnerWords = (states) =>
  [1, 2, 3]
    .filter((level) => states.some((s) => s.request.level === level))
    .map((level) => `HSK ${level}. ${vocabulary(level)}`)
    .join("\n");
const describe = ({ request }, i) =>
  `${i + 1}. HSK ${request.level}, topic ${request.topic}. Length: ${lengths[request.length]}. Form: ${styles[request.style]}`;

async function suggest(states, writers, { ask }, existing) {
  const { answer } = await ask(
    writers,
    `You plan original readings for adults who learn Mandarin. Think in Chinese. Suggest ${suggestions} plots for each reading below. The ${suggestions} must differ in people, situation and kind of ending, not only in details.

${standard}

The library already has these. Do not repeat a plot, situation or kind of ending:
${existing.join("\n")}

Readings:
${states.map((s, i) => describe(s, i) + (s.refused ? `\n   Refused before: ${s.refused}` : "")).join("\n")}

The word lists below are strict. Every object, place and action that a plot at that level depends on must be in its list. Build the plot from words that are there, such as people, food, times, numbers and prices.
${beginnerWords(states)}

For each reading return n and ${suggestions} plots. Write each plot in Chinese in 2 to 4 sentences: who, where, what they want, what happens and exactly how it ends.`,
    object({ readings: list(object({ n: integer, plots: list(text) })) }),
    ({ readings }) =>
      states.map((_, i) => {
        const plots = readings.find((r) => r.n === i + 1)?.plots ?? [];
        if (plots.length !== suggestions)
          throw Error(`Reading ${i + 1} needs ${suggestions} plots`);
        return plots;
      }),
  );
  return answer;
}

async function pick(states, plots, pickers, { ask }, existing, last) {
  const { answer } = await ask(
    pickers,
    `You are the editor of a Mandarin reader for adults, from mainland China. For each reading below, pick the plot that readers would enjoy most.

${standard}

Refuse a plot that is dull, contrived, implausible in China today or predictable. The readings appear side by side, so the picked plots must also differ from each other and from the library in people, situation and kind of ending.
${last ? "Pick one plot for every reading." : "Pick 0 if none of the plots is good enough. Say in reason what is wrong with them."}

Refuse a plot at a level listed here if it depends on an object or action that its words cannot say:
${beginnerWords(states)}

The library and the plots picked so far:
${existing.join("\n")}

${states.map((s, i) => describe(s, i) + "\n" + plots[i].map((p, j) => `   ${j + 1}) ${p}`).join("\n")).join("\n\n")}

For each reading return n, pick, a short reason, and plot: the picked plot in Chinese. Repair a weak link or a flat ending in it if you can do so in a few words. Leave plot empty when pick is 0.`,
    object({
      readings: list(object({ n: integer, pick: integer, reason: text, plot: text })),
    }),
    ({ readings }) =>
      states.map((_, i) => {
        const choice = readings.find((r) => r.n === i + 1);
        if (!choice || choice.pick < (last ? 1 : 0) || choice.pick > suggestions)
          throw Error(`Reading ${i + 1} has no valid pick`);
        if (choice.pick && !choice.plot.trim())
          throw Error(`Reading ${i + 1} has no plot`);
        return choice;
      }),
  );
  return answer;
}

// Adds request.plot to each state.
export async function choosePlots(states, library, tools) {
  const { agents, writers, reviewers } = tools.config;
  const writersOf = (state) => rotate(writers, state.turn);
  const existing = library.map(summary);
  for (let round = 1; round <= rounds; round++) {
    const waiting = states.filter((s) => !s.request.plot);
    const batches = [];
    for (const family of new Set(waiting.map((s) => agents[writersOf(s)[0]].family))) {
      const same = waiting.filter((s) => agents[writersOf(s)[0]].family === family);
      while (same.length) batches.push(same.splice(0, readingsAtOnce));
    }
    const plots = await Promise.all(
      batches.map((batch) => suggest(batch, writersOf(batch[0]), tools, existing)),
    );
    // One batch after another, so that each picker sees what was picked before.
    for (const [i, batch] of batches.entries()) {
      const pickers = independent(reviewers, agents, writersOf(batch[0])[0]);
      const choices = await pick(batch, plots[i], pickers, tools, existing, round === rounds);
      choices.forEach(({ pick, reason, plot }, j) => {
        const { request } = batch[j];
        if (!pick) {
          batch[j].refused = reason;
          return;
        }
        delete batch[j].refused;
        request.plot = plot.trim();
        existing.push(`HSK ${request.level} ${request.topic}: ${request.plot}`);
      });
    }
  }
}
