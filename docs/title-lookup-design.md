# Word lookup in reading titles

Status: approved on 2027-01-01.

## Purpose

Words in a reading can be selected for their pinyin and meaning, but words in its title cannot. In a rough count, about a third of the 177 library titles have a word that does not appear in the reading, so it cannot be looked up there either.

## What people see

- Each word in the title can be selected and behaves like a word in the text. Page view opens the note at the bottom of the screen. Study view opens word details.
- The note has the same parts: pinyin, the meaning in the title, other pronunciations, Play, Translate, Save and More. Translate shows the English title.
- Word details say "In this title" instead of "In this sentence".
- Save for Anki uses the title and its translation as the example.
- In Study view, pinyin above the title follows the Pinyin setting. The English title stays below it.
- In Page view, the title looks the same as now until a word is selected. The arrow keys move from the title into the text.

## Rules

- Selecting a title word records an encounter but does not change the saved place.
- Title words do not count toward level coverage, reading length or the words recorded by Mark as read.
- Play reading still starts with the text, not the title.

## Approaches

| Approach | Trade-off |
| --- | --- |
| Same lookup as the text, with checked words (chosen) | Gives the same quality as the text. Every library title needs pinyin and meanings prepared once. |
| Same lookup, with automatic words | No preparation, but some pinyin is wrong, such as "qún zǐ" for 裙子, and the meanings are only common dictionary senses. |
| One note for the whole title | Shows the translation sooner, but single words cannot be looked up or saved. |

## Data

- Each library file gets `titleWords`, and `titlePhrases` when needed, in the format of `words` and `phrases`.
- The existing meanings steps prepare them: two agents answer separately and a third settles differences. The 177 titles need one run, which uses the agent accounts. New readings get them in the pipeline.
- Checks reject a library file whose title words are missing or do not match its title.
- The server sends the title's words with the reading. Readings generated in the app are split automatically and show common meanings, as their text does.
- The database and backups do not change.

## Sound

A title word plays its recording if there is one. Otherwise it uses the device voice. The recording script will include title words the next time it runs.

## Tests

- Every library title matches its words, and a generated reading gets title words automatically.
- In the browser, a title word opens its meaning in both views, can be saved, and leaves the saved place unchanged.
- The title is checked at 320 pixels wide, in landscape, in both color schemes and with the keyboard.
