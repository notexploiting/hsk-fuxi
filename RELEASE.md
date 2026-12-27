# LuluDu · 鹿鹿读 v0.13.0

The library has 18 new readings, with recordings. It now has 130.

## New readings

- **HSK 1:** 妈妈在医院？ and 一杯茶
- **HSK 2:** 你在看什么？ and 没吃到的鱼
- **HSK 3:** 妈妈看手机的时候, 一张纸 and 爬山还是睡觉
- **HSK 4:** 太甜了
- **HSK 5:** 楼下的小店, 买一点, 下午的秘密, 周五晚上, 爸爸的手表, 第一次带实习生 and 先交两百件
- **HSK 6:** 包饺子, 老家天天吃 and 听完录音以后

A local Qwen model wrote the drafts. Claude and ChatGPT corrected them and checked their levels. No native speaker has read them yet.

## Recordings

After the upgrade, the app downloads the new recordings when it starts. It keeps the ones it already has. A few rare words have no recording and use the device voice.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.13.0`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. Existing backups, accounts, progress and recordings still work.
