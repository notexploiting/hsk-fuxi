# HSK Fuxi Reader v0.8.0

## Changes

- Selecting a word in a library reading shows its meaning in that sentence. Before, the lookup showed the first two dictionary senses, so 闻 in 闻起来很香 was explained as "to hear; news". Word details highlight the sense used in the sentence among the others.
- Phrases such as 闻起来 have their own explanation below the word.
- All 112 library readings have meanings. AI models chose and checked them. A native speaker has not reviewed them.
- The six built-in readings have checked pinyin.
- Readings generated in the app show the first dictionary senses, labelled "Common meanings".
- The page scrolls when the lookup would cover the selected word.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing people, passwords, readings, progress and settings are kept. The meanings are added at startup.

The Compose file pins 0.8.0, binds to loopback and mounts a persistent volume. See the README for backups and rollback.
