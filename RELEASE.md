# HSK Fuxi Reader v0.10.0

## Changes

- Readings, words and characters are played from recordings made with Qwen3-TTS instead of the device voice. Words with several readings, such as 长, are played as the pinyin shows.
- Selecting a word plays it. **Play reading** reads the whole text. **Resume** continues from the start of the sentence that was interrupted.
- The lookup lists the other readings of a word with their meanings, and each can be played.
- The app downloads the recordings after it starts. This is about 210 MB and happens once. Later versions download only what is new.
- Azure speech is removed, with its key and region settings. Older backups can still be restored.

A few rare words, and readings generated in the app, have no recording and use the device voice.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing people, passwords, readings, progress and settings are kept.

The Compose file pins 0.10.0, binds to loopback and mounts a persistent volume. To prevent the download, set `RECORDINGS_URL=off` in the .env file next to it. See the README for backups and rollback.
