# LuluDu · 鹿鹿读

A self-hosted Mandarin guided reader for simplified Chinese. It starts with a library of original bilingual readings, an offline dictionary and 5,000 HSK 2.0 vocabulary entries. In Library, choose HSK 3 and **Dialogues**, then open **吃饭了吗？**. Tap any word to see its pronunciation and meanings. The default interface is English.

Choose how much of Lulu the deer to see in **Settings → Reading preferences → Show Lulu in this browser**. **Often** also shows her in the Library and after a finished reading. **Sometimes** keeps her to sign-in, a first visit, empty lists and errors. **Never** hides her. The choice applies to everyone using this browser. The logo stays visible.

## Install v0.17.0

LuluDu was previously called HSK Fuxi Reader. The Docker image keeps its original package name so existing installations can upgrade by changing only the version. Keep the Compose project name, data volume and any `FUXI_VOLUME` setting so the app can find existing accounts and progress.

Docker can retrieve the release Compose file directly from the image. For a locally delivered image archive, use the offline installation below.

```sh
mkdir -p luludu && cd luludu
docker run --rm --entrypoint cat ghcr.io/notexploiting/hsk-fuxi-reader:0.17.0 /app/compose.yaml > compose.yaml
docker compose pull
docker compose up -d --wait
```

Open <http://localhost:3000>. From a terminal use `open http://localhost:3000` on macOS, `xdg-open http://localhost:3000` on Linux, or `Start-Process http://localhost:3000` in PowerShell. Requires Docker with Compose v2 and a recent browser: about Safari or iOS 17.5, Chrome 123 or Firefox 120, or later. The release image targets linux/amd64 and linux/arm64. The service binds to loopback and has no password by default. See [Sign-in and public access](#sign-in-and-public-access) before opening it to other devices.

### Install from an image archive

Place the matching architecture's image archive and release compose.yaml in the same directory. Run these commands there, substituting arm64 for amd64 on Apple Silicon or ARM Linux.

```sh
docker load -i hsk-fuxi-reader-0.17.0-amd64.tar.gz
docker compose up --pull never -d --wait
```

## Reading

- The Library has three tabs. Prose holds stories and articles, Dialogues holds conversations and chats, and Songs holds lyrics. The number on each tab follows the search, level and state.
- Readings open in Page view, set like a printed Chinese article without pinyin, English or study labels. Select a word for its pinyin and meaning at the bottom of the screen. **Translate** shows the sentence or title in English, **Save** keeps the word for Anki and **More** opens the full entry. 听 reads the text aloud. 版式 changes the text size and background, and switches to Study view. The left and right arrow keys move between words, and Enter opens one.
- Study view shows one sentence at a time with pinyin and translation options. The points below about pinyin and translation apply to it. The app remembers the view.
- Open a reading to start it. Selecting a word in the text, revealing a translation, selecting a sentence, or playing a sentence saves your place. You can also select words in the title without changing your saved place. **Mark as read** at the end of Study view, or 读完 at the end of Page view, records exposure to the words in the reading and offers the next one. A finished reading opens at the start and keeps its status. The icon beside a reading in the Library also changes its status.
- Pinyin can appear over all words, new words, or no words. Each definition shows contextual pinyin and the meaning in that sentence, and highlights it among the dictionary senses. Readings generated in the app show common meanings instead. Some pronunciation choices depend on context, and automatic analysis can make mistakes. Punctuation retains its original position.
- A word is **Known** after you select **I know this word** or import it from Anki. **Undo known** reverses this. All other words are **New** and receive pinyin under **New words** regardless of selected level. Words that reached scheduled review in 0.8.0 or earlier also count as known.
- Opening definitions records encounters. Characters have their own records. Vocabulary progress counts distinct words and distinct Hanzi separately.
- The language selector in Settings stays labeled **English / 中文**. Choose English, a graded interface from HSK 1 to 6, or full Chinese. Graded modes show English when any word in a Chinese message exceeds the interface level. Reading level is independent.
- Level coverage counts occurrences of segmented Hanzi words at or below the selected level divided by all segmented Hanzi-word occurrences. Unknown words are included in the denominator. Punctuation is excluded. The stored fraction uses the edition selected at creation.

## Use with Anki

The reader does not schedule reviews. Anki does that, and files move words between the two.

To mark words you already study as known:

1. In Anki, open Browse and search for your deck with `-is:new`, for example `deck:Mandarin* -is:new`. Without `-is:new` the file also contains cards you have not studied.
2. Select all the cards, choose Notes → Export Notes, and choose Notes in Plain Text.
3. In the reader, open Settings → Import known words from Anki and choose the file. A summary opens. Check the counts, then select **Mark as known**.

The reader uses the column with the most words from its dictionary. Import a newer file at any time. Importing only adds known words.

To make cards from readings, select a word and then **Save**, or **Save for Anki** in the word details. Vocabulary → Saved for Anki lists these words and downloads them as a file. In Anki, choose File → Import. Each word becomes a Basic card with its pinyin, meaning, sentence and translation, tagged `luludu`. A word that is already in another deck gets a second card.

## Generate readings

Open Settings → AI services, choose a provider, save its connection details, then **Test connection and list models**. Choose or enter an exact model ID and select **Save model**. Library → Generate readings takes a level and quantity, with optional topic and length. Generation runs on the server. You can leave the page. Each success is saved immediately. Interrupted or failed items can be retried using the current provider and model. **Cancel batch** stops pending work and signals the current request.

| Provider | Connection |
| --- | --- |
| Ollama | Local HTTP server, model discovery at /api/tags and structured output at /api/chat. Pull a suitable multilingual model on that server first, for example `ollama pull qwen2.5:7b`. |
| Google Gemini | Gemini Developer API key, models.list and generateContent. |
| OpenAI / ChatGPT models | OpenAI API key, model discovery and Responses API. Choose a text-generation model with Responses API access. |
| Anthropic Claude | Anthropic API key, model discovery and Messages API. |

Hosted services need API access and may charge separately from consumer subscriptions. They receive the practice terms, topic and generation instructions. The offline library requires no provider. Connection tests check discovery; generating a reading exercises the model itself.

**Ollama on the host.** The default server URL inside the container is `http://host.docker.internal:11434`. Docker Desktop on macOS and Windows exposes the host by this name. The supplied Compose file also provides the host-gateway mapping for Linux. Configure Ollama to listen on an address reachable from Docker. On Linux, set `Environment="OLLAMA_HOST=0.0.0.0:11434"` in `sudo systemctl edit ollama`, then run `sudo systemctl daemon-reload` and `sudo systemctl restart ollama`. On macOS run `launchctl setenv OLLAMA_HOST "0.0.0.0:11434"` and fully restart Ollama. On Windows set the user environment variable `OLLAMA_HOST` to `0.0.0.0:11434` and quit and restart Ollama. Limit inbound access to trusted Docker clients with the host firewall. If Ollama runs in another container on the same network, enter its service name and port instead.

## Generate library readings

This is separate from Library → Generate readings in the app. The pipeline runs on a computer signed in to the Claude and Codex command line tools and uses those subscriptions. It writes audited readings to data/library, which every installation then includes. It needs Node 24 and `npm ci`.

```sh
npm run generate -- --level 2 --count 20
npm run generate -- --level 3 --topic 租房子 --style chat --length long
npm run generate -- --resume
npm run generate -- --audit READING-ID
npm run generate -- --explain READING-ID
npm run generate -- --titles READING-ID
npm run generate -- --titles all
```

| Step | Who | Result |
| --- | --- | --- |
| Plot | A writer, then a different model family | Three plots for each reading. The other family picks one or asks for three more |
| Write | The same writer | Chinese only, using the HSK word list for the level, the plot and practice words that no reading contains yet |
| Edit | A different model family | Corrects lines a native speaker would not say, until none are left or four rounds have passed |
| Judge | One agent from each model family | Each reads only the finished Chinese. The reading is rejected unless all of them would publish it |
| Translate | A writer | English for each sentence, and notes |
| Pinyin | Two agents separately | Word boundaries and pinyin. A third agent settles any difference |
| Audit | A different model family than the writer | Checks Chinese, pinyin, English and notes. Corrected Chinese, pinyin or meaning is checked again |
| Meanings | Two agents from different model families separately | The meaning of each word in its sentence, the matching dictionary sense, and phrases. A further agent settles differences and checks the phrases |
| Title | Pinyin and meaning agents | Word boundaries, pinyin, meanings, dictionary senses and phrases for the audited title |
| Check | Code | Vocabulary level, one valid syllable for each character, no missing translation |

The library pipeline checks the title and body against HSK 2.0 during drafting, after editing and after corrections. Listed words count at their own level. The title must stay within level. At most 5% of body word occurrences may fall outside the level, with one distinct exception per 40 words rounded up. Readings of six sentences or more must use at least two distinct words introduced at the requested level. The checker also accepts common forms that the list leaves out, such as 吃饭, 他们, 哪儿 and 上面, from the level in `commonForms` in scripts/check.js. These forms give no target-word credit. Review grammar and word boundaries separately. Automatic segmentation can misread a phrase such as 扣押金.

Topics come from scripts/topics.txt, least used first. Styles are chat, dialogue, story, diary, drama, article, essay and post. Lengths are short, medium, long and full. A full reading is a page of prose in paragraphs, from 200–300 characters at HSK 1 to 1,500–2,000 at HSK 6. Use it with story, essay, article or diary. `--jobs` sets how many readings run at once. The default is 1, which suits a computer with 8 GB of memory, because each reading starts up to two Claude or Codex processes.

A run can be stopped at any time. `--resume` continues from the last finished step. `--explain` adds meanings to an existing reading, or to every reading without them when given `all`. When an account fails or reaches its limit, another agent takes over for 15 minutes. If no suitable agent is left, the reading waits for `--resume`. Finished states in var/finished list every correction and its reason. Rejected readings are in var/rejected.

`--titles` prepares the words of an existing title. `--titles all` prepares titles that still need words in batches of ten. Run it again after an interruption to finish the remaining titles.

To check glosses even when both annotators agree, set `glossReviewers` in scripts/agents.json to two distinct configured agent names, for example `["gemma", "local"]` after adding Gemma as a second Ollama agent. The first proposes changes and the second verifies them. This optional pass checks four sentences at a time. Each proposal records the original gloss, replacement, reason and decision in the run log. The pipeline clears the original dictionary sense when the meaning changes.

Set models, accounts and roles in scripts/agents.json. For the local model, set `OLLAMA_URL` in .env. AI review reduces errors but does not replace a native reader. Review new files before committing them, then rebuild the image or restart the server. A corrected file replaces the installed text and keeps the learner's status and place.

## Listen

Selecting a word plays it. **Play reading** reads from the open sentence to the end. It is 听 in Page view and above the text in Study view. While it plays, a player at the bottom of the screen pauses, stops, changes the speed and moves between sentences. A word selected during a reading interrupts it, and **Resume** continues from the start of that sentence. Words with several readings, such as 长, have a recording for each one, and the lookup lists them all.

Choose a speed from 0.5× to 2× in the player. The speed changes immediately for recordings and is saved for readings, words and characters. The device voice uses the new speed the next time it speaks.

The library sentences, words and characters are recorded with [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS), an open source voice model. The recordings are not in the repository or the image. When the app starts, it downloads the ones it does not have from the [recordings release](https://github.com/notexploiting/luludu/releases/tag/recordings) into DATA_DIR/recordings (var/recordings when run from this folder, /data/recordings in the container). The first download is about 225 MB and needs twice that much free space while it is unpacked. The app can be used meanwhile. `docker compose logs reader` shows when it is finished. If it fails, the app tries again every 10 minutes.

To prevent downloads, set `RECORDINGS_URL=off` in the .env file next to compose.yaml. To download from another server, set it to the address of the folder with the packs.

Text without a recording, such as a reading generated in the app, uses the device voice chosen in Settings → Mandarin audio. Device voices cannot follow the pinyin.

### Make recordings

`npm run record` finds everything in the library and dictionary that has no recording, records it on another computer and copies the results to var/recordings. This includes words in reading titles. A corrected sentence is recorded again. `npm run generate` does this after saving new readings when `RECORD_HOST` is set. If a run is interrupted, start it again to continue. `npm run record -- --collect` only copies finished recordings.

The recording computer needs a Mac with Apple silicon and about 16 GB of free memory. In ~/Projects/hsk-fuxi-recordings on that computer, create a Python 3.12 environment in .venv with qwen-tts, qwen-asr, pypinyin and pedalboard. They ask for different versions of transformers. 4.57.6 works for both. Then set these in .env here:

```sh
RECORD_HOST=user@recording-computer
RECORD_SSH="ssh -i /path/to/key"
```

Each recording is checked with speech recognition and made again if the sounds differ from the text. Single characters are also checked for tone by pitch, and heard a second time with some noise. A word is made again if it was heard as another word with other tones, or has a gap in it. Every recording is brought to the same pace, about five syllables a second, so that a speed chosen in the player sounds alike for characters, words and sentences. A recording more than 15% away from it is made again. Smaller differences are corrected without changing the pitch. report.jsonl on the recording computer lists the result for each one. Voices for speakers are in scripts/voices.json. Recording stops if a speaker has none, so add new speakers there first. A changed voice applies to new recordings only. Remove the old files to record those sentences again.

### Publish recordings

`npm run publish-recordings` puts the recordings that no pack contains, or that were made again, in a new pack. It attaches the pack to the recordings release and adds it to data/recordings.json. A pack that contains every recording replaces the earlier ones in that file. Commit that file. Installations download the new pack after they are upgraded. It runs on macOS and needs the `gh` command with write access to the repository. Do not remove or replace a published pack, because released versions of the app still download it.

## Sign-in and public access

There is no password by default. Anyone who can open the app can then change learning data and use the saved API keys. Set a password before other devices can reach it:

```sh
docker compose exec reader node password.js
```

This is the owner's password. The username typed at the first correct sign-in becomes the owner's username, so sign in before sharing the address. Run the same command to reset a forgotten password. Add a username to reset another person's.

The server stores scrypt hashes of passwords and hashes of session tokens in /data/login.json. A sign-in lasts 30 days. Five wrong passwords for one username block it from that address for 15 minutes. Twenty block the address.

### More people

The owner adds people under Settings → Users. Each person has their own settings, progress, generated readings and backups, stored in a separate database under /data/users. The library is the same for everyone. Removing a person deletes their database.

People you add need no keys or setup. AI use is off until the owner allows it for that person. They then generate readings with the owner's provider and keys, which they cannot see or change. The owner can read everyone's data in the volume.

### Public access

To open the app to the internet, put a reverse proxy with HTTPS in front of it, such as Caddy, and forward only the proxy's HTTPS port on the router. The proxy must pass the Host header and set X-Forwarded-For and X-Forwarded-Proto. Caddy does this by default:

```
luludu.example.com {
  reverse_proxy 192.168.1.10:3000
}
```

Set `REQUIRE_LOGIN=1` in the container's environment so that the app refuses all requests if the password file is ever missing. Place it in a compose.override.yaml, along with the port that the proxy uses:

```yaml
services:
  reader:
    environment:
      REQUIRE_LOGIN: "1"
    ports: !override
      - "3000:3000"
```

## Persistence and backup

The named volume contains the owner's data in /data/reader.sqlite, other people's in /data/users, /data/recordings, /data/credentials.json and /data/login.json if a password is set. Keys are stored server-side in an owner-only file (0600). The host and volume administrators can read them. Settings never returns saved keys to the browser. Saving an empty key removes it. Use Settings → Learner backup to export or restore a JSON snapshot of readings, positions, settings, exposures, cards, ratings and characters. A restore replaces learner data in a single SQLite transaction. Keys, recordings and generation jobs are excluded.

For a complete volume backup, stop the app first. **This archive contains credentials**. Store it privately.

```sh
umask 077
docker compose stop
docker compose run --rm --no-deps -T --user root reader tar -C /data -czf - . > luludu-volume-backup.tgz
docker compose start
```

### Upgrade and roll back

Back up the volume and save the old compose.yaml. To upgrade an exact-version install, select the new image tag in compose.yaml (or download the new release's Compose file), then pull and recreate the container.

```sh
cp compose.yaml compose.previous.yaml
# Edit the image tag in compose.yaml to the desired published version.
docker compose pull
docker compose up -d --wait
```

For a compatible rollback, restore the previous Compose file and repeat pull and up. If the previous release cannot read the migrated database, restore the **matching pre-upgrade volume backup** into a fresh named volume. Keep the upgraded volume for recovery. Going back from 0.9.0 to 0.3.0 always needs that backup, because 0.3.0 cannot read the list of users. In a POSIX shell, choose a previously unused volume name and retain it in the project's .env file for subsequent Compose commands.

```sh
docker compose stop
cp compose.previous.yaml compose.yaml
export FUXI_VOLUME="luludu-restored-$(date +%s)"
docker compose pull
docker compose run --rm --no-deps -T --user root reader tar -C /data -xzf - < luludu-volume-backup.tgz
docker compose up -d --wait
echo "FUXI_VOLUME=$FUXI_VOLUME" >> .env
```

## Data and additional editions

See [data/ATTRIBUTION.md](data/ATTRIBUTION.md) for pins, licenses, counts and the import command. Each written form is its stable word ID. Membership is keyed by edition and written form, with the earliest applicable level. Human-authored readings retain paragraph arrays, aligned sentence pairs, stable sentence IDs and UTF-16 token offsets. Node's ICU Chinese word tokenizer is augmented with dictionary compound matching. Contextual readings use pinyin-pro.

To install another edition, add data/edition-NAME.json before building, containing an array of `["simplified written form", level]` pairs. Use levels 1–6 with this release's level controls. Provide matching dictionary records for every member. Extend the import and count tests for the new source. Startup installs membership for each new edition. Existing positions, word histories and character records are independent of membership. Changing existing edition data or dictionary records in an existing volume requires a versioned migration. The Settings selector enumerates installed editions. The automated suite installs a second edition only in its temporary test copy.

## Development and release

Node 24 serves the interface and SQLite API directly. The production image installs the three checksum-locked JavaScript packages from vendor/ offline. Development browser tests additionally use Playwright Core.

```sh
npm ci
npm test
npm start
```

For the browser acceptance test, start a disposable fresh instance and run `npx playwright-core install chromium`, then `node tests/browser.cjs --navigation` and `node tests/browser.cjs`. After restarting/replacing that container, run `node tests/browser.cjs --after-restart`. READER_URL overrides the server URL and CHROMIUM can point to an existing Chromium executable. These tests change data in that instance.

Pull requests run the backend and browser suites. A semantic version tag runs the same checks and publishes the versioned GHCR image with its Git revision, plus a GitHub Release and compose.yaml. The repository needs Actions enabled and package/content write permission. GHCR package visibility must allow anonymous pulls. To verify, use a clean Docker credential directory and fresh volume on a Docker host:

```sh
export DOCKER_CONFIG="$(mktemp -d)"
export FUXI_VOLUME="luludu-release-check-$(date +%s)"
docker pull ghcr.io/notexploiting/hsk-fuxi-reader:0.17.0
docker compose up -d --wait
curl --fail http://127.0.0.1:3000/health
```
