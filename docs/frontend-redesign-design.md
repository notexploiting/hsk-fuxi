# Frontend fixes and redesign

## Purpose

LuluDu is a public project. It should feel finished on phones and computers. The bugs come first, as their own change. The new look follows.

## Decisions

- Keep plain JavaScript, one stylesheet and no build step. A framework rewrite was considered and declined, because it adds risk without changing how the app looks. A restyle in CSS alone was declined, because the player, word panel and list rows need new markup.
- Chinese reading text uses Song type. The interface uses system type. Lists are ruled. The one accent color is the green of Lulu's book. The whole app follows the light or dark setting of the device, and Page view keeps its own background setting.
- Phones have a bottom navigation bar. A row in the Library opens the reading. One player bar replaces Play, Pause, Resume and Stop. The word panel has icons with labels in the interface language. The language menu is only in Settings.
- The address shows the open screen (`#read/ID`, `#vocabulary`, `#settings`), so Back, Forward and reload work. Back closes an open dialog or word panel first.
- A Library level choice is still saved as the reading level, because the first visit starts there. A Vocabulary level choice is not saved.
- A reading marked Read or Unread opens at the start.
- Lulu has three settings in each browser. **Often** is the default. She is then on the Continue block, at the end of a reading that was just finished and where Sometimes shows her. **Sometimes** shows her at sign-in, on a first visit, in empty results and on errors. **Never** hides her. She is never beside text being read, in the player, dialogs or navigation. The older values `on` and `off` mean Often and Never.
- Plain wording, and never using color as the only cue, stay as rules in AGENTS.md.

## Order of work

1. Server: meanings in Vocabulary, position after a status change, library readings after a restore. Tests in tests/reader.test.js.
2. Navigation: late answers, addresses, kept filters, failure screens.
3. Reading: saved place, player, word panel, dialogs, keyboard focus.
4. Layout faults: dark dialogs, Settings on phones, notices, touch targets.
5. Redesign: tokens and shell, Library, Page and Study views, word dialog, Vocabulary, Settings, sign-in.
6. Lulu settings and smaller artwork, web app icon and manifest, README and AGENTS.md.

Each step runs `npm test` and tests/browser.cjs.

## Check with care

- An answer that arrives after the reader has moved on.
- A phone keyboard that adds a space, or a Chinese input method that uses Enter.
- A connection that fails while a screen opens.
- A reading opened again and again without scrolling.
- A saved mascot setting from v0.11.
