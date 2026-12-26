# HSK Fuxi Reader v0.10.1

## Changes

Choose a speed from 0.5× to 2× beside **Play reading**. The speed changes immediately for recordings and is saved for readings, words and characters. The device voice uses the new speed the next time it speaks. In Study view, the controls are above the text. In Page view, open the 版式 menu.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing people, passwords, readings, progress and settings are kept.

The Compose file pins 0.10.1, binds to loopback and mounts a persistent volume. To prevent the download, set `RECORDINGS_URL=off` in the .env file next to it. See the README for backups and rollback.
