# LuluDu · 鹿鹿读 v0.14.0

All 130 readings have been checked again, and every recording now has the same pace.

## Readings

- 47 readings have more natural wording, about 100 lines in total.
- Some pinyin and word meanings are corrected.

Claude and ChatGPT agents checked the readings and agreed on the changes. No native speaker has read them yet.

## Recordings

- Characters, words and sentences are recorded again at one pace, so the speed you choose in the player sounds the same for all of them.
- Every sentence has a recording. The word 迎合 and 18 pronunciations of single characters, most of them rare, may use the device voice.

After the upgrade, the app downloads the new recordings when it starts, about 210 MB. It needs twice that much free space while it unpacks them. Until then, it plays the old recordings, and changed sentences use the device voice.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.14.0`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. Existing backups, accounts, progress and recordings still work.
