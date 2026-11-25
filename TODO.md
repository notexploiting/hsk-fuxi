# Code readability to-do

Make each flow easier to follow from the first user action to the result. Keep existing behavior during readability passes. Run the relevant tests after each pass.

## Readability passes

- [x] Reader and audio. Separate opening a reading, stepping through playback, showing reading content, and recording completion. Make playback cleanup easy to find. [Reader](src/pages/Reader.tsx) · [Playback](src/lib/readingPlayback.ts) · [Speech](src/lib/tts.ts)
- [x] Setup and settings. Give diagnostic answers, imports, and profile saves clear handlers. Keep each settings section close to the actions it controls. [Setup](src/pages/Setup.tsx) · [Settings](src/pages/Me.tsx)
- [x] Profile storage and startup. Trace startup, profile switching, backup imports, and resets in the order they happen. Explain why the storage key stays fixed until reload and which writes must happen before cleanup. [Startup](src/App.tsx) · [Profiles](src/state/profiles.ts) · [Reset](src/lib/profileReset.ts) · [Backup](src/lib/backup.ts)
- [x] Dictionary and word lookup. Add a short worked example of word segmentation. Clarify HSK list membership, compound difficulty, and how the app decides what a learner knows. Make search ranking and cache invalidation easy to find. [Segmentation](src/lib/segment.ts) · [Knowledge](src/lib/knowledge.ts) · [Search](src/lib/search.ts) · [Dictionary loading](src/state/dict.tsx)
- [x] Quiz and review. Make it clear when a round chooses its questions or cards, how answers update progress, and when a new round starts. [Quiz](src/pages/Quiz.tsx) · [Review](src/pages/Review.tsx)
- [x] AI reading and chat. Trace a reading from request through streaming, save, retry, and prefetch. Trace each chat reply and correction back to the message it belongs to. Keep lazy loading. [Generation](src/ai/run.ts) · [Chat](src/pages/ChatRoom.tsx)
- [ ] Interface labels and data build. Clarify how a label switches languages and trace the steps that produce the dictionary files. [Interface labels](src/i18n/T.tsx) · [Data build](scripts/build-data.mjs)

## Confirmed bugs

- [ ] Word detail decodes route parameters twice. Opening `/#/words/%25` throws a `URIError`. Use the parameter React Router supplies and cover this URL with a regression test. [Word detail](src/pages/WordDetail.tsx)

## Test gaps

- [x] Test playback cleanup and late speech callbacks. [Playback tests](tests/reading-playback.test.ts)
- [ ] Check in a browser that playback stops when leaving or switching readings.
- [x] Check quiz replay, review grading, and whether a missed quiz word enters the review deck.
- [x] Check that late chat replies and corrections stay with the conversation and message that initiated the request. [Chat reply tests](tests/chat-replies.test.ts)
- [ ] Keep the existing tests for failed imports, interrupted resets, and legacy profile storage when changing profiles.

## Documentation

- [ ] Update setup and reset instructions to match the current interface. Replace screenshots that show the old design. [README](README.md) · [Screenshots](docs/screenshots/)

## Completed

- [x] Simplified the paste and subtitle import flow and the vocabulary diagnostic.
- [x] Kept repeated cues in SRT and VTT imports and matched separate ASS translations by their full start and end times. Added regression tests for both fixes.
