# LuluDu · 鹿鹿读 v0.15.0

The library has 21 new readings, with recordings. It now has 151.

## New readings

- **HSK 1:** 写我的名字 and 狗回家了吗？
- **HSK 2:** 黑衣服, 电影开始了, 妈妈写了什么？ and 和老师一起坐车
- **HSK 3:** 给爸爸打电话, 下午开会, 右边的头发 and 小饭馆哪天休息？
- **HSK 4:** 六杯茶, 问路, 那条蓝裙子, 明天考试，今天问什么？ and 打不开的门
- **HSK 5:** 红椅子, 七月最常穿的衬衫, 纸上的三件事 and 周一还是周三
- **HSK 6:** 左边好像还有地方 and 没退的邻居群

Claude and ChatGPT wrote and checked them. No native speaker has read them yet.

## Generate library readings

These changes affect only `npm run generate`:

- Plots are chosen for all new readings before any are written.
- A reading is kept only if a judge from each model family would publish it.
- The level check accepts names and common forms such as 哪儿 and 一点儿. Corrections above the level are left out.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.15.0`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. The app downloads the new recordings when it starts. Existing backups, accounts, progress and recordings still work.
