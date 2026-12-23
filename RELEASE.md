# HSK Fuxi Reader v0.6.0

## Changes

- The Library has three tabs. Reading holds prose, Dialogues holds conversations and chats, and Songs holds lyrics. Each tab shows how many readings match the current search, level and state.
- The Library shows the number of characters in each reading.
- Finish in Page view opens the next unread reading of the same kind.
- Six HSK 3 stories and diaries are divided into paragraphs. Their words are unchanged.
- The reading pipeline has an essay style and a full length, which produces a page of prose sized for the level.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing people, passwords, readings, progress and settings are kept, and existing readings are sorted into the tabs. Backups made with earlier releases can be restored.

The Compose file pins 0.6.0, binds to loopback and mounts a persistent volume. See the README for backups and rollback.
