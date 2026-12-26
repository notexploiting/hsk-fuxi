# Vocabulary and dictionary

Level membership uses all six hsk-vocab-json files from [Clement Venard's hsk-vocabulary](https://github.com/clem109/hsk-vocabulary/tree/f3dc9d12ae00d04fa3676b0bd4c43cd58de2c264), commit f3dc9d12ae00d04fa3676b0bd4c43cd58de2c264. Its MIT license permits redistribution and is included in LEVEL-LICENSE. The original list credits gigacool/hanyu-shuiping-kaoshi.

Pronunciations and English meanings are extracted from [Yanis Zafirópulos's complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary/tree/7ac65bf1a6387d35f1ade478906172a19311c7f9), commit 7ac65bf1a6387d35f1ade478906172a19311c7f9. Its compilation license is MIT (SOURCE-LICENSE). Dictionary definitions credit [CC-CEDICT contributors and MDBG](https://www.mdbg.net/chinese/dictionary?page=cc-cedict). The adapted dictionary.json is redistributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), including the full license in CC-BY-SA-4.0.txt. The definitions retain their share-alike terms independently of the app's MIT license.

The importer selects simplified headwords, pinyin and English senses. It discards radicals, frequency, example sentences and part-of-speech fields. It trims and NFC-normalizes level-list headwords. For a missing pronunciation it adds that level source's pinyin and translations. Common lowercase readings precede capitalized proper names. Multiple pronunciations remain available under one written form. Search folds case, syllable spacing, tone marks and numeric tones, with ü indexed as v. The app ships original bilingual readings written for this project. Files in data/library name the AI agents that wrote and checked them.

| HSK 2.0 level | Source entries | Distinct written forms within level |
| --- | ---: | ---: |
| 1 | 150 | 150 |
| 2 | 150 | 147 |
| 3 | 299 | 298 |
| 4 | 601 | 598 |
| 5 | 1300 | 1300 |
| 6 | 2500 | 2500 |
| Total | 5000 | 4993 |

These are the pinned source's assignments, including its 299/601 split. Duplicate source entries for forms such as 长 and 还 are counted in the source column.

From the repository root, reproduce the artifacts with Python 3 and Git:

```sh
git clone https://github.com/clem109/hsk-vocabulary /tmp/luludu-levels
git -C /tmp/luludu-levels checkout f3dc9d12ae00d04fa3676b0bd4c43cd58de2c264
git clone https://github.com/drkameleon/complete-hsk-vocabulary /tmp/luludu-dictionary
git -C /tmp/luludu-dictionary checkout 7ac65bf1a6387d35f1ade478906172a19311c7f9
python3 scripts/import.py /tmp/luludu-levels /tmp/luludu-dictionary
sha256sum -c data/SHA256SUMS
```

Public interface translations are authored in interface.txt. Run node scripts/language.js after changing them. It assigns each complete Chinese message the highest required vocabulary level or full-Chinese-only if a term is outside the edition.
