# HSK Fuxi Reader v0.2.0

## Changes

- The library has 51 readings, up from 6. They cover HSK 1 to 6, with most at HSK 3. New readings are added to existing installations at startup.
- Library readings added in this version have stored word-by-word pinyin, speaker names and study notes. AI models from different companies wrote and checked them. A native reader has not reviewed them all.
- Each AI provider keeps its own model, and each speech engine keeps its own voice.
- `npm run generate` writes and audits more library readings from a source checkout. See the README.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing readings, progress and settings are kept.

If the wrong model or voice was already saved in v0.1.0, select it once more in Settings. A learner backup exported from v0.2.0 may not restore in v0.1.0.

The Compose file pins 0.2.0, binds to loopback and mounts a persistent volume. See the README for backups and rollback.
