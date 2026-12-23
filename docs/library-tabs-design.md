# Library tabs and full-page readings

## Purpose

The Library mixed conversations with prose. People who want to read a page of Chinese could not find one, and the prose was short.

## Decisions

- The Library has three tabs: Reading, Dialogues and Songs. It opens on Reading. Each tab shows how many readings match the current search, level and state, so a match in another tab is visible.
- A library file with the style `song` is a song. Any other reading is a dialogue when at least half of its sentences have a speaker. Everything else is Reading. The same rule sorts readings a person generates.
- The kind and the number of Chinese characters are stored in two added columns. The database version stays 3, so v0.5.0 can still open the file. Backups made before this change can be restored, and missing values are worked out.
- Finish in Page view opens the next unread reading of the same kind and level.
- The pipeline has a length called `full`. Its size depends on the level: 200–300 characters at HSK 1, then 300–450, 500–700, 800–1,000, 1,000–1,500 and 1,500–2,000 at HSK 6. The code checks the length.
- Full readings are standalone prose without speakers. Series with chapters were considered and declined.
