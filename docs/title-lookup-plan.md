# Title lookup implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Words in a reading's title can be selected and looked up like words in its text.

**Architecture:** The title is treated as one more sentence. Library files store its checked words, the server sends it as `titleSentence` beside `body`, and both views pass it to the existing lookup. It stays out of `body`, so place, coverage, length, Mark as read and playback do not change.

**Tech stack:** Node 24, plain browser JavaScript, `node --test`, playwright-core.

**Spec:** [title-lookup-design.md](title-lookup-design.md)

## Global constraints

- Follow AGENTS.md. Add no dependencies. Do not change the database or the backup format.
- `titleWords` is a list of `[hanzi, pinyin, meaning, sense]`. The sense is left out when none fits. `titlePhrases` is a list of `[hanzi, meaning]`, left out when empty.
- Selecting a title word records an encounter and does not change the saved place.
- Page view looks the same as now until a word is selected.
- Word details say "In this title", in Chinese "在这个标题里".
- Work on the branch `title-lookup`. Leave docs/offline-design.md out of every commit.
- Do not change the version, publish recordings or deploy.

## Review focus

Cases the spec does not spell out. Each has a test in the task named.

- A title with digits or Latin text, such as 五车10F: 10F is plain text and cannot be selected (Task 3).
- A corrected library title: an existing installation gets the new title with matching words (Task 3).
- A word that appears twice, such as 换 in 照片换不换: closing its details returns focus to the one selected (Task 4).
- A title word selected while the reading plays: Resume continues the same sentence (Task 4).
- A failed lookup of a title word: the selection clears, so the next tap tries again (Task 4).

## Task 1: Prepare title words in the pipeline

**Files:** scripts/pipeline.js, scripts/check.js, scripts/generate.js, README.md, tests/pipeline.test.js

**Produces:**

- `explainTitles(readings, names, { ask, config }): Promise<string[]>` in pipeline.js. Sets `titleWords` and `titlePhrases` on each reading and returns the agents used.
- `npm run generate -- --titles READING-ID` and `--titles all`.

- [ ] **Step 1: Create the branch and commit the two documents**

```bash
git switch -c title-lookup
git add docs/title-lookup-design.md docs/title-lookup-plan.md
git commit -m "Describe word lookup in reading titles"
```

- [ ] **Step 2: Write the failing tests**

`fakeAgent` must answer pinyin and meaning requests for a title before it looks at `overrides`, and leave them out of `calls`, so that the other tests keep their meaning. Such a request contains the line `1. ` + title. Answer pinyin with the draft words listed in the prompt, and meanings with `explainAll`.

- "a finished reading has the words of its title": the result of `produceWith().result` has `titleWords.map(([w, py]) => [w, py])` equal to `[["还", "huán"], ["钱", "qián"]]`, every word has a meaning, and `agents.title` is not empty.
- "title words must match the title": `checkReading` throws when `titleWords` belong to another title, when a word has no meaning, and when `titlePhrases` has a phrase that is not in the title.
- "titles are prepared together": `explainTitles` with two readings that already have words and meanings sets the right words on each, leaves both `paragraphs` unchanged, and makes one pair of pinyin requests in total.
- "title words take one line in a file": `format(reading)` contains `\n  "titleWords": [[` and, parsed again, equals the reading.

- [ ] **Step 3: Run `node --test tests/pipeline.test.js`.** The four new tests fail and the others pass.

- [ ] **Step 4: Implement `explainTitles`**

Build one temporary reading and call the existing `annotate` and `explain` on it. They only work on sentences without words or meanings, so the texts serve as context:

```js
// The title is the first sentence of each paragraph, and the text follows it.
const titles = readings.map((r) => ({ speaker: "标题", zh: r.title, en: r.english }));
const state = {
  reading: {
    title: readings.map((r) => r.title).join("；"),
    english: readings.map((r) => r.english).join("; "),
    paragraphs: readings.map((r, i) => [titles[i], ...r.paragraphs.flat()]),
  },
  names, agents: {}, log: [],
};
```

Pass `save() {}` in the tools. Add to `names` every body word of two or more characters that the dictionary lacks, so that a name is split the same way in the title and the text. Copy `words` and `phrases` from `titles` to the readings, and delete an old `titlePhrases` when there are none. Return the unique names in `state.agents`.

- [ ] **Step 5: Add a `title` step at the end of `steps`**

It runs after the audit, which can still change the title. It calls `explainTitles([state.reading], state.names, tools)` and stores the result in `state.agents.title`.

- [ ] **Step 6: Check and format the new fields**

`checkReading` runs `checkWords` and `checkMeanings` on the title when `titleWords` is present. `format` writes `titleWords` and `titlePhrases` on one line each, directly before `paragraphs`. Files without them must come out unchanged.

- [ ] **Step 7: Add `--titles` to generate.js**

`all` selects library readings without `titleWords`. Send 10 readings at a time, in order. After each batch, set `agents.title`, run `checkReading` and write the files, so that a stopped run continues by running the command again. Pass the readings' speakers as `names`. Print each title with its words, pinyin and meanings. This option starts no recording.

- [ ] **Step 8: Document `--titles`** beside `--explain` in README.md, and add the title step to the pipeline table.

- [ ] **Step 9: Run `npm test`.** Everything passes. Commit as "Prepare the words of reading titles".

## Task 2: Prepare the 177 library titles

**Files:** data/library/*.json, scripts/check.js, tests/pipeline.test.js

**Consumes:** `--titles` from Task 1.

- [ ] **Step 1: Write the failing test.** In "every library file passes the checks", assert that `reading.titleWords?.[0][2]` is set, with the message `file + " has no title words"`. Run `node --test tests/pipeline.test.js`. It fails for the first file.

- [ ] **Step 2: Try one title.** Run `npm run generate -- --titles hsk4-76d52dd1`. The title is 那条蓝裙子, and 裙子 must be `qún zi`. `git diff` shows only `agents.title`, `titleWords` and perhaps `titlePhrases` added.

- [ ] **Step 3: Run `npm run generate -- --titles all`.** This uses the Claude and Codex accounts: 18 batches with four to six requests each. If an account reaches its limit, run it again later.

- [ ] **Step 4: Review all 177 titles by hand**

Read the printed list. Use a script in the scratchpad to list title words whose pinyin differs from the same word in the reading's text, and settle each from the meaning. Check 裙子, 袖子, 饺子 and 裤子 (neutral `zi`), tone changes of 一 and 不 against the pinyin standard in pipeline.js, names such as 陈姐, 老何, 豆豆 and 成都, and titles where a word stands for something else, such as 红衣服没来. Correct the files directly.

- [ ] **Step 5: Require title words.** `checkReading` throws "The title has no words" when `titleWords` is missing. Give readings built inside tests title words where they now need them.

- [ ] **Step 6: Run `npm test`.** Everything passes. `git diff --stat` lists 177 library files. Commit as "Add checked words to the library titles".

## Task 3: Send the title as a sentence

**Files:** server.js (`case "read"`), tests/reader.test.js

**Produces:** the `read` response has `titleSentence: { id, zh, en, tokens, phrases? }`, in the same form as a sentence in `body`. Its id is `<reading id>.title.1`.

- [ ] **Step 1: Write the failing tests**

- In "library readings use stored pinyin, speakers and notes": the Hanzi and pinyin of the word tokens in `r.titleSentence` equal the file's `titleWords`, `zh` equals `file.title`, `en` equals `file.english`, and no sentence in `body` has its id.
- "digits in a title are not a word": for hsk2-a6920cd6 (五车10F), the tokens with `word` true are 五 and 车, and all tokens joined give the title.
- In "a corrected library file replaces the text…": also change `title` to 你吃饭了吗, with matching `titleWords`. After the restart, `read` returns the new title and words.
- "a generated title is split automatically": a reading generated by the fixture (早上, "Morning") has one title word, 早上, with pinyin and without `en`.

- [ ] **Step 2: Run `node --test tests/reader.test.js`.** The new assertions fail because `titleSentence` is undefined.

- [ ] **Step 3: Implement.** Find the library file once for both `notes` and the title. Call `prepare(r.id + ".title", [[{ zh, en, words, phrases }]], new Map(), r.level)` and take its only sentence. Without `words`, `prepare` already splits the text automatically.

- [ ] **Step 4: Run `npm test`.** Everything passes. Commit as "Send the words of the title with a reading".

## Task 4: Select title words in both views

**Files:** public/app.js, public/style.css, data/interface.txt, public/lang.js (generated), README.md, tests/browser.cjs

**Consumes:** `r.titleSentence` from Task 3.

- [ ] **Step 1: Keep the existing browser tests on the text**

In tests/browser.cjs, change `.word` to `.line .word` and `.token` to `.sentence .token` wherever a test means the text. Leave `.word.selected`. In "article .word" selectors, use `article .line .word`.

- [ ] **Step 2: Write the failing browser test**

Add `async function titleLookup(page, button, call)` and run it with `--navigation`. It opens 照片换不换 (hsk6-43137c23) with the saved place at the middle sentence, and asserts:

- Page view: selecting the first title word opens `#gloss` with its Hanzi, pinyin and stored meaning. Translate shows "Should We Change the Photo?". Save changes to Saved, and the saved word's `zh` is 照片换不换.
- Page view: the saved place is the same after selecting the word.
- Page view: ArrowRight from the last title word focuses the first word of the text.
- Page view: with `**/api/word` aborted, selecting a title word leaves no `.word.selected`. After the route is restored, one tap opens the note.
- Study view: selecting the second 换 opens details with "In this title" and without "In this sentence". Closing them focuses the second 换, not the first. The saved place is the same.
- Study view: the title shows `rt` elements with Pinyin set to All, and none with Off. "Should We Change the Photo?" is shown once below the title.

In `recordedPlayback`, select a title word while sentence two plays, close the details and select Resume. Sentence two plays again.

- [ ] **Step 3: Run it against a fresh instance and see it fail**

```bash
DATA_DIR=$(mktemp -d) PORT=3999 RECORDINGS_URL=off node server.js &
READER_URL=http://127.0.0.1:3999 node tests/browser.cjs --navigation
```

Expected: a timeout waiting for a word in `h1`.

- [ ] **Step 4: Share the word elements in app.js**

- Move the word span of `drawPage` into `pageWord(token, s): HTMLElement`. The title and the text both use it. Title punctuation is printed as it is.
- Move the token loop of `drawReader` into `addWords(line, s): void`, which fills an element with grouped word buttons. The title and the text both use it.
- Each title `h1` has `id = r.titleSentence.id`, so `wordAt` finds its words, and has `lang="zh-CN"`. It does not get the class `line` or `sentence`, which mark saved places.

- [ ] **Step 5: Leave the place alone.** `position(s)` returns at once when `s === r.titleSentence`, with a comment that the title is not a place in the text.

- [ ] **Step 6: Label the title.** `inSentence` adds `title: s === r.titleSentence`, and `word` chooses "In this title" when it is set. Add `In this title|在这个标题里` after `In this sentence` in data/interface.txt and run `node scripts/language.js`. The diff of lang.js shows only the new entry.

- [ ] **Step 7: Style the Study title.** Title buttons inherit the heading font, stay at least 44 pixels high, and wrap between words without pinyin touching the line above.

- [ ] **Step 8: Update README.md.** Say that words in the title can also be selected and do not change the saved place.

- [ ] **Step 9: Run the browser suites.** With a fresh instance for each group, run `--navigation`, then `--slow`, then the suite without options. All pass. Run `npm test` too.

- [ ] **Step 10: Look at both views.** Take screenshots of the long title “今天吃还是明天吃？”——年轻人为什么爱上了菜市场 at 320 pixels wide and at 844 × 390, in light and dark, with Pinyin on All in Study view. Nothing is cut off, no line starts with a closing mark, and the selected word stays above the note. Compare Page view with `main`: the unselected title looks the same. Stop the server and delete its data folder.

- [ ] **Step 11: Commit** as "Look up words in the title of a reading".

## Task 5: Include title words in recordings

**Files:** scripts/record.js (`allJobs`), README.md, tests/reader.test.js

- [ ] **Step 1: Write the failing test.** "words in titles are recorded": for every `[w, py]` in every library `titleWords`, `allJobs()` has a job with the file `wordFile(w, py)`. If the dictionary already covers them all, test a library reading with a title word it lacks by giving `allJobs(readings = library)` a parameter.

- [ ] **Step 2: Run `node --test tests/reader.test.js`.** The new test fails.

- [ ] **Step 3: Implement.** Add the title words of each reading to the pairs in `allJobs`, after the words of the text. Add no sentence jobs for titles.

- [ ] **Step 4: Update the recordings section of README.md** to say that title words are included. Do not run the recording script.

- [ ] **Step 5: Run `npm test`.** Everything passes. Commit as "Include title words in the recordings".
