# LuluDu · 鹿鹿读 v0.11.0

HSK Fuxi Reader is now LuluDu. New backups download as `luludu-backup.json`. Anki exports use `luludu-anki.txt` and the tag `luludu`. Existing Anki cards keep their tags.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.11.0`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. Existing backups, accounts, progress and recordings still work.
