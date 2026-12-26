# LuluDu · 鹿鹿读 v0.11.1

The new antler book logo appears in the header and browser tab. Nine illustrations of Lulu appear on the sign-in screen, in the library and during tasks such as generating readings. The reading pages stay free of mascot illustrations.

To hide Lulu, uncheck **Settings → Reading preferences → Show Lulu in this browser**. This setting applies to everyone using that browser, including before sign-in. The logo stays visible.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.11.1`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. Existing backups, accounts, progress and recordings still work.
