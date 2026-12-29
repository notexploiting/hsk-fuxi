# LuluDu · 鹿鹿读 v0.15.1

Some speakers in three of the readings added in v0.15.0 had the wrong voice. Their lines are recorded again.

- **周一还是周三 (HSK 5):** The wife now has a woman's voice and the husband a man's.
- **左边好像还有地方 (HSK 6):** The driver now has a man's voice.
- **妈妈写了什么？ (HSK 2):** 张老师 no longer has the same voice as the daughter.

`npm run record` now stops if a speaker has no voice in scripts/voices.json. Before, it guessed one.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.15.1`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. The app downloads the new recordings when it starts. Existing backups, accounts, progress and recordings still work.
