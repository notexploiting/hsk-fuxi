# HSK Fuxi Reader v0.7.0

## Changes

- The library has 30 more readings in full paragraphs, five for each HSK level, for a total of 112. They are stories, personal essays, features and a diary entry, from about 200 characters at HSK 1 to about 1,600 at HSK 6. They are in the Reading tab. AI models wrote and checked them. A native speaker has not reviewed them.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing people, passwords, readings, progress and settings are kept. The new readings are added at startup.

The Compose file pins 0.7.0, binds to loopback and mounts a persistent volume. See the README for backups and rollback.
