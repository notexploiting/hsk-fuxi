# HSK Fuxi Reader v0.9.0

## Changes

- Settings → Import known words from Anki marks the words in an Anki text export as known. It shows the number of words at each HSK level before changing anything.
- 存 in the word lookup, or **Save for Anki** in the word details, collects a word with its pinyin, meaning, sentence and translation. Vocabulary downloads the list as a file of Basic cards for Anki.
- The Review page and the rating buttons are hidden. Words are New or Known. Existing review data is kept, and words that had reached scheduled review count as known.
- Backups include the saved words. Older backups can still be restored.
- Settings no longer extends past the edge of a phone screen.

See "Use with Anki" in the README for the steps. When exporting from Anki, search with `-is:new` to leave out cards you have not studied.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing people, passwords, readings, progress and settings are kept.

The Compose file pins 0.9.0, binds to loopback and mounts a persistent volume. See the README for backups and rollback.
