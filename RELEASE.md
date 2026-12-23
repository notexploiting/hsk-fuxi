# HSK Fuxi Reader v0.3.0

## Changes

- You can set a password for the app. It is off by default. Run `docker compose exec reader node password.js` to set or change it.
- With a password set, the app can be opened to other devices or placed behind an HTTPS reverse proxy. See "Sign-in and public access" in the README.
- Set `REQUIRE_LOGIN=1` in the container's environment to refuse all API requests until a password is set.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing readings, progress and settings are kept.

Versions before 0.3.0 ignore the password. Do not roll back to one while other devices can reach the app.

The Compose file pins 0.3.0, binds to loopback and mounts a persistent volume. See the README for backups and rollback.
