# LuluDu · 鹿鹿读 v0.17.0

The library has 26 new readings for HSK 3, with recordings. Each fills about a page. The library now has 177.

## New readings

- **Stories:** 到门外站一会儿, 两把椅子, 医院的电梯, 面包还在呢, 早上四点的鸟, 奶奶卖自行车, 看飞机的爸爸, 九楼见, 左脚, 给周老师, 用左手写字, 你们听 and 把桌子搬出去
- **Essays:** 星期三下午的电影, 一直没换的手机号, 店里的音乐, 楼下的人, 冰箱门, 四块钱 and 走到树下
- **Articles:** 雪上的字, 中间那家店的椅子, 车门关上以前 and 陈姐很少说再见
- **Diaries:** 大家都在 and 会叫的新鞋

Claude and ChatGPT wrote and checked them. No native speaker has read them yet.

## Corrections

The pinyin of 一百 is now yì bǎi in six earlier readings.

## Generate library readings

These changes affect only `npm run generate`:

- Plots are refused if the ending can be guessed halfway through or explains itself.
- The pinyin rules now cover 一百, 一千 and numbers that end in 一.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.17.0`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. The app downloads the new recordings when it starts. Existing backups, accounts, progress and recordings still work.
