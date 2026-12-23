# HSK Fuxi Reader v0.5.0

## Changes

- Readings open in Page view, set like a printed Chinese article without pinyin, English or study labels. Select a word to see its pinyin and meaning.
- 版式 in Page view changes the text size, background and audio, and switches to Study view, the earlier sentence-by-sentence layout. The app remembers the view.
- The library has 31 more readings across HSK 1 to 6, for a total of 82. AI models wrote and checked them. A native speaker has not reviewed them.
- The reading pipeline has an article style.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing people, passwords, readings, progress and settings are kept. The new readings are added at startup.

The Compose file pins 0.5.0, binds to loopback and mounts a persistent volume. See the README for backups and rollback.
