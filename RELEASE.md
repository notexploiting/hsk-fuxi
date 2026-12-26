# LuluDu · 鹿鹿读 v0.12.0

The reader has a new design for phones and computers, and many faults in navigation, saved places and layout are fixed.

## Changes

- Phones have a navigation bar at the bottom. Select anywhere on a row in the Library to open a reading. Search shows results as you type. The Reading tab is now called Prose.
- The word note is smaller. The player uses icons and starts from the open sentence. The end of a reading offers the next one.
- Lulu has three settings in **Settings → Reading preferences**: Often, Sometimes and Never. Often is the default. If you hid Lulu before, she stays hidden. The setting applies to everyone using that browser.
- The language menu is now only in Settings.
- LuluDu has its own icon when you add it to a phone's home screen.

## Fixes

- Back, Forward and reload work. The Library keeps its filters and scroll position after a reading.
- The saved place in a reading no longer drifts, including when the text size changes. A reading marked Read or Unread opens at the start.
- A slow answer no longer replaces the screen opened after it. If the server cannot be reached, the app shows a message and **Try again**.
- Common meanings of a word come before rare ones.
- Dialogs in dark mode, the phone layout and keyboard focus are corrected.

## Browsers

The new design needs a recent browser: about Safari or iOS 17.5, Chrome 123 or Firefox 120, or later. It has been tested only in Chrome and Chromium.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.12.0`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. Existing backups, accounts, progress and recordings still work.
