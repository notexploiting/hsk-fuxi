# LuluDu · 鹿鹿读 v0.16.0

This release makes the app more reliable, easier to use on phones and more accurate.

- **Progress:** Your place is kept when you leave a reading quickly, close the tab or use a second device. Restoring a backup and importing words no longer overwrite newer data.
- **Slow connections:** A late answer no longer opens over another screen, and settings are saved in order.
- **Sound:** Only one tab plays at a time. Resume no longer repeats a sentence, and finishing a reading stops the sound.
- **Phones and tablets:** Songs keep their lines, Settings fits narrow screens, controls are easier to tap, and the player stays in reach below a word's note.
- **Study view:** The next reading is offered at the end.
- **Text:** Corrected translations, meanings, pinyin, notes and quotation marks in the readings. English titles share one style, and error messages say what went wrong.
- **Accounts:** `password.js` no longer creates an owner when the name is unknown.

The recordings are unchanged.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.16.0`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. Existing backups, accounts, progress and recordings still work.
