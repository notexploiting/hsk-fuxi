# HSK Fuxi Reader v0.4.0

## Changes

- Several people can use one installation. Each has their own settings, progress, reviews, generated readings and backups. The owner adds people under Settings → Users.
- Sign-in uses a username and password. People can change their own password.
- API keys, providers and the Ollama address belong to the owner. Other people do not see them. The owner decides who may use AI.
- AI and speech services are optional and folded away in Settings. Generate readings appears once a model is set.
- The Save buttons for API keys, the model, the Ollama address and the Azure region are visible again.

## Install or upgrade

Back up the volume before upgrading. Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. Existing readings, progress, settings and the v0.3.0 password are kept and belong to the owner.

If a password is set, the username typed at the first correct sign-in becomes the owner's username. Sign in before sharing the address.

Going back to v0.3.0 requires the volume backup made before the upgrade, because v0.3.0 cannot read the list of users.

The Compose file pins 0.4.0, binds to loopback and mounts a persistent volume. See the README for backups and rollback.
