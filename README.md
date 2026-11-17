# 复习 Fùxí

Mandarin reading, chat and review practice built around the HSK 2.0 word lists, tailored to your level and learning goal: structured HSK study, talking to locals, family and culture, or a bit of everything.

<p>
  <img src="docs/screenshots/reader-chat.png" width="24%" alt="A family WeChat chat reading with pinyin over unknown words" />
  <img src="docs/screenshots/word-popup.png" width="24%" alt="Tapping a word shows pinyin, meanings and characters" />
  <img src="docs/screenshots/reader-drama.png" width="24%" alt="A TV-drama scene reading" />
  <img src="docs/screenshots/home.png" width="24%" alt="Home screen with progress per HSK level" />
</p>

## What's in it

- **First-time setup and learner profiles.** Create a named profile or import a Fùxí backup. Pick HSK 1–6 yourself or try an optional 18-question vocabulary diagnostic. Choose your learning goal, known vocabulary band, pinyin, translations, chat feedback, audio, and appearance. Each profile has separate settings, progress, readings, chats, and an optional API key.
- **Endless readings at your level.** With a Claude API key, the app writes new colloquial readings on demand: family group chats, friends' chats, TV-drama scenes, original song lyrics, stories, 朋友圈 posts, diaries. Each one is built from the HSK words up to your level, and weaves in 5–12 words you haven't met yet, so every word gets practised over time. It streams in as it's written and the next one is pre-written in the background.
- **A built-in library that covers every HSK 1–3 word.** 30 hand-written readings in the same styles, with an English line for every line and notes on spoken expressions. Together they use all 598 distinct HSK 1–3 words; a test checks this.
- **Tap any word.** You get pinyin (tone-coloured), the HSK meaning, the full CC-CEDICT entries (120k words, so lyrics and subtitles work too), each character, the sentence it was in, and audio. You can mark it known or add it to review.
- **Pinyin only where you need it.** Above-word pinyin can be on for every word, only for words you don't know, or off. Unknown words are underlined by type: within your level, above your level, or not on the HSK lists.
- **Your own text.** Paste song lyrics, WeChat messages or drama subtitles (`.srt`, `.vtt`, `.ass`, `.lrc`, `.txt`) and every word becomes tappable. Bilingual subtitles keep their English. The app lists the words you don't know before you start, and AI can translate the lines.
- **Chat practice.** Text with Mom, Dad, Grandma, a cousin, a friend, a coworker, or someone new. They write casual WeChat-style messages at your level. You get corrections on your messages with a more natural phrasing, suggested replies, and a "help me say…" button that turns English into Chinese.
- **Review and quizzes.** Saved words go into a spaced-repetition deck with the sentence you found them in. Quizzes cover meaning, pronunciation (including tone traps such as mǎi/mài), listening, and fill-in-the-blank from a reading. Words you miss are added to review automatically. You can export your words to Anki.
- **The interface is in Chinese where you can read it.** Each label is shown in Chinese if every word in it is within your HSK level, and in English otherwise, with optional small English hints underneath. When you move up a level, more of the interface switches to Chinese. A test checks that the Chinese labels stay within HSK 1–3.
- **Built to grow.** HSK 2.0 levels 1–6 (4,995 words) are included. Change your level in **我的 → 我的汉语水平** and the readings, chat, quizzes, word lists and interface all adapt.
- **Audio, offline, phone-ready.** Text-to-speech uses your device's Mandarin voice and can play a single word, a line, or the whole reading with the current line highlighted. It installs as an app (PWA) and works offline except for the AI features. Light and dark themes.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

The first time you open the app with no saved learner data, setup offers **Choose level / diagnostic** or **Import your profile**. There is no account service: returning on another device means importing an exported Fùxí JSON backup.

Select the HSK level you want to work towards and the vocabulary band you already know, then choose your learning goal and preferences. New profiles start at **HSK 1 with no vocabulary assumed known**. The optional diagnostic samples three vocabulary questions at each level; it suggests a starting level and marks only correctly answered words as known. It is a rough vocabulary guide, not an official placement or speaking assessment. You can adjust its suggestion before saving.

Your goal changes home suggestions, preferred reading styles, chat partners and scenarios, and AI instructions. HSK study uses standard, textbook-style Mandarin; conversation practice emphasizes practical spoken interactions; family and culture keeps the original chats, dramas, and songs. All modes retain access to the full library and practice tools.

Use **Me → Learner profiles** to rename the current learner, switch learners, or add/import someone else. Use **Me → Your learning goal**, **My level**, and the display/voice settings to adjust the experience later. To bring in individual words you already know from Anki, paste your deck's word list into **Import known words**.

Existing browser data is automatically retained as **My profile**, with its saved level, vocabulary, API key, readings, and chats. Older profiles without a goal keep the family and culture experience. Export backs up only the current profile and excludes its API key. Imports are validated and create a separate profile, preserving other learners’ data. Older version 1 backups are supported.

**Me → My data → Reset profile & return to welcome** opens an in-page confirmation. Confirming clears the current learner’s vocabulary, review deck, quiz history, reading history, activity, saved readings, chats, settings, and API key, then opens the welcome screen with **Import your profile** and **Choose level / diagnostic**. The profile name and other learners are kept. Export a backup first if you want to retain the old data. Refreshing during setup returns to this welcome screen until setup is completed; either importing a backup or completing fresh setup updates the same learner without adding a duplicate profile.

### Turning on AI (optional, recommended)

1. Create an API key at [console.anthropic.com](https://console.anthropic.com/settings/keys).
2. Paste it in **我的 → AI · Claude** and press **试一下 (Test)**.

The key is stored only in your browser's localStorage, and requests go straight from your browser to Anthropic. There is no server in between. Approximate cost per reading:

| Model | Cost per reading | Notes |
| --- | --- | --- |
| Claude Opus 5.5 (default) | ~5–10¢ | Best, most natural writing |
| Claude Sonnet 5.5 | about half of Opus | Faster |
| Claude Haiku 5.5 | under 1¢ | Fastest |

A chat message costs much less than a reading.

Everything except AI works without a key, including the built-in library, the dictionary, review, quizzes and your own pasted text.

## Deploying

The app is fully static: `npm run build` produces `dist/`, which you can host anywhere.

- **GitHub Pages:** `.github/workflows/deploy.yml` runs the tests and deploys every push to `main`. Enable it once under **Settings → Pages → Source: GitHub Actions**. Pages on a private repo requires a paid GitHub plan; otherwise use one of the hosts below.
- **Netlify / Vercel / Cloudflare Pages:** set the build command to `npm run build` and the output directory to `dist`.

The app uses hash routing (`/#/read/...`) and relative asset paths, so it works under any sub-path without extra configuration.

## How it works

| Piece | Choice |
| --- | --- |
| App | Vite + React 19 + TypeScript, Tailwind CSS v4, React Router (hash) |
| State | Zustand. A localStorage registry selects the learner; settings/progress and IndexedDB readings/chats use separate keys per profile. Legacy data keeps its original keys. Switching profiles reloads the app so in-flight work cannot write into another learner’s state |
| Dictionary | Official HSK 2.0 (2012) lists, levels 1–6, plus CC-CEDICT, loaded as static files and cached by the service worker |
| Word segmentation | Most-probable-path search using corpus word counts (as jieba does), with a small preference for HSK words. Compounds made of HSK words (这个, 看不懂, 你们) count as known when their parts are |
| AI | `@anthropic-ai/sdk` in the browser using your key. Requests use structured outputs (Zod schemas), streaming for readings, prompt caching for the system prompt and word list, and server-side refusal fallbacks. The AI code is lazy-loaded |
| Speech | Web Speech API (`speechSynthesis`) |
| Offline | `vite-plugin-pwa` (Workbox) |

### Tests

```bash
npm test               # all unit tests
npm run check:library  # per-reading report: word counts, words beyond HSK 3, coverage
```

The test suite checks the following:

- The built-in library uses every HSK 1–3 word, and every line has an English translation.
- Every Chinese interface label is within HSK 1–3, except labels marked `beyond`.
- Segmentation, pinyin conversion, search, the subtitle and lyrics parsers, quiz generation and spaced-repetition scheduling all work.
- Setup defaults, legacy migration, profile isolation across reloads, backup round-trips and validation, API-key exclusion, goal-aware AI instructions, and diagnostic scoring work.

## Extending it

- **Next HSK level:** select it in **我的**. The HSK 4–6 data is already included.
- **More built-in readings:** add a `.txt` file to `src/content/library/`. The format is documented at the top of `src/lib/reading.ts`:

  ```
  title: 中文标题 | English title
  style: chat
  me: 我
  ---
  妈妈: 吃饭了吗？ | Have you eaten?
  ---
  > 吃饭了吗 | "Have you eaten?" — a way of saying "I care about you"
  ```

  Run `npm run check:library` to see which words it adds.
- **Interface text:** add an entry to `src/i18n/strings.ts`. The test will tell you if the Chinese goes beyond HSK 3.
- **Another word-list standard (for example HSK 3.0):** `scripts/build-data.mjs` builds `public/data/hsk2.json` from level lists. Point it at another set of lists, write the result to a new file, and load that file in `src/lib/data.ts`. The rest of the app only uses `dict.level()` and `dict.wordsUpTo()`.
- **Refreshing the dictionary:** run `npm run data`. This downloads the sources again and rebuilds `public/data/`.

## Project layout

```
src/
  ai/            Claude prompts, schemas, generation/chat (lazy-loaded)
  components/    word popup, tappable Chinese text, layout, UI kit
  content/       built-in readings (*.txt)
  i18n/          level-adaptive interface strings
  lib/           dictionary, segmentation, pinyin, search, quiz, SRS, subtitles, TTS
  pages/         Home, Library, Reader, Paste, Generate, Words, WordDetail, Practice, Review, Quiz, Chat, Me
  state/         stores (settings, progress, library, generation)
public/data/     hsk2.json, cedict.txt (generated by scripts/build-data.mjs)
tests/           vitest suites
```

## Data and licences

- [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) (via the `cedict-json` package), licensed CC BY-SA 4.0. `public/data/cedict.txt` is a derived work under the same licence.
- HSK 2.0 (2012) word lists with definitions from [hskhsk.com](https://github.com/glxxyz/hskhsk.com) (MIT).
- Word frequency ranks from [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (MIT).
- Corpus word counts from [jieba](https://github.com/fxsjy/jieba) (MIT).
- The built-in readings and song lyrics are original.
