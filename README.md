# 复习 Fùxí

Mandarin reading, chat and review practice built around the HSK 2.0 word lists, tailored to your level and learning goal: structured HSK study, talking to locals, family and culture, or a bit of everything.

<p>
  <img src="docs/screenshots/reader-chat.png" width="24%" alt="A family WeChat chat reading with pinyin over unknown words" />
  <img src="docs/screenshots/word-popup.png" width="24%" alt="Tapping a word shows pinyin, meanings and characters" />
  <img src="docs/screenshots/reader-drama.png" width="24%" alt="A TV-drama scene reading" />
  <img src="docs/screenshots/home.png" width="24%" alt="Home screen with progress per HSK level" />
</p>

## What's in it

- **First-time setup and learner profiles.** Create a named profile or import a Fùxí backup. Pick HSK 1–6 yourself or try an optional 18-question vocabulary diagnostic. Choose your learning goal, known vocabulary band, pinyin, translations, chat feedback, audio, and appearance. Each profile has separate settings, progress, readings, chats, and separate AI settings.
- **Endless readings at your level.** With an AI provider configured, the app writes new colloquial readings on demand: family group chats, friends' chats, TV-drama scenes, original song lyrics, stories, 朋友圈 posts, diaries. Each one is built from the HSK words up to your level, and weaves in 5–12 words you haven't met yet, so every word gets practised over time. It streams in as it's written and the next one is pre-written in the background.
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

On the **Learner profiles** screen, choose **Create profile** or **Import backup**. To move a learner to another browser or device, export a Fùxí JSON backup and import it there.

Choose your target HSK level and the vocabulary band you already know. New profiles default to **HSK 1** and **Individual words only**. You can take the optional vocabulary diagnostic on the same screen. It samples three questions at each level, suggests a starting level, and marks correctly answered words as known. You can adjust the suggested level before continuing. On **Profile details**, enter a name and select a learning goal, then choose your preferences and select **Save profile**.

Your goal changes home suggestions, preferred reading styles, chat partners and scenarios, and AI instructions. HSK study uses standard, textbook-style Mandarin; conversation practice emphasizes practical spoken interactions; family and culture keeps the original chats, dramas, and songs. All modes retain access to the full library and practice tools.

Use **Me → Learner profiles** to rename the current learner, switch learners, or select **Add or import a profile**. Use **Me → Your learning goal**, **My Chinese level**, and the display and voice settings to adjust the experience later. To bring in individual words from Anki, paste your word list into **Import known words**.

Existing browser data is automatically retained as **My profile**, with its saved level, vocabulary, API key, readings, and chats. Older profiles without a goal keep the family and culture experience. Export backs up only the current profile and excludes its API key. Imports are validated and create a separate profile, preserving other learners’ data. Older version 1 backups are supported.

Under **Me → My data**, select **Reset profile** and confirm. This clears the current learner’s progress, saved readings, chats, settings, and API key. The profile name and other learners are kept. Export a backup first if you want to retain the old data.

After a reset, the **Learner profiles** screen offers **Set up profile** and **Import backup**. Both update the learner you just reset. Refreshing returns you to this screen until you save the profile.

### AI providers

Open **Me → AI** and select a provider. **Test connection** sends a short request to the selected model.

- **Claude** uses the existing Anthropic API key and model choice. Get a key from the [Anthropic Console](https://console.anthropic.com/settings/keys).
- **Gemini** uses a key from [Google AI Studio](https://aistudio.google.com/apikey). The default is [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite). You can enter a different Gemini model that supports structured outputs.
- **Ollama** uses a server URL and an installed model name from `ollama list`. Use a model that supports [structured outputs](https://docs.ollama.com/capabilities/structured-outputs).

Requests go straight from the learner’s browser to the selected provider. Backups exclude both API keys and the Ollama server URL. The built-in library, dictionary, review, quizzes, and pasted text work without AI.

#### Ollama on a remote Mac via Tailscale

If you already have an HTTPS Ollama endpoint with CORS enabled for `https://notexploiting.github.io`, enter its base URL and model in **Me → AI → Ollama**. For a standard Ollama install listening on the Mac’s loopback port, use the included proxy.

1. On the Mac Studio, with Ollama running, run `node scripts/ollama-proxy.mjs` from the repository and leave it running. The proxy listens on loopback and only forwards chat requests from the configured app origin.
2. In a second terminal on the Mac, run `tailscale serve --bg --https=8443 http://127.0.0.1:11435`. Copy the HTTPS URL that Tailscale prints, including the port. [Tailscale Serve reference](https://tailscale.com/docs/reference/tailscale-cli/serve)
3. From a device connected to your tailnet, open Fùxí. In **Me → AI → Ollama**, enter that URL and the exact model name from `ollama list`, then select **Test connection**. If the browser asks for local network access, allow it for Fùxí.

For a different app origin, set `FUXI_APP_ORIGIN` when starting the proxy. For example, use `FUXI_APP_ORIGIN=http://localhost:5173 node scripts/ollama-proxy.mjs` for local development. For Ollama on the same device as the browser, you can instead enter `http://127.0.0.1:11434` directly. [Ollama origin settings](https://docs.ollama.com/faq)

If you already have an HTTPS tailnet endpoint that requires `Host: localhost:11434`, run the proxy on the device running the local Fùxí app. Replace the example tailnet URL and use the exact origin in your browser’s address bar.

```bash
FUXI_APP_ORIGIN=http://127.0.0.1:5173 \
OLLAMA_UPSTREAM_URL=https://mac-studio.example.ts.net:8443 \
node scripts/ollama-proxy.mjs
```

Leave the proxy running and enter `http://127.0.0.1:11435` as the Ollama server URL.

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
| AI | Claude, Gemini, and Ollama use structured outputs and stream readings. Claude also uses prompt caching and server-side refusal fallbacks. The AI code is lazy-loaded |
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
  ai/            provider clients, prompts, schemas, generation/chat (lazy-loaded)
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
