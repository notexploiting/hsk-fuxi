# LuluDu · 鹿鹿读 v0.16.2

Browsers now show new images as soon as LuluDu is upgraded. In v0.16.1, a browser that had saved the black logo could keep showing it for up to a day.

If you added LuluDu to a home screen, the old icon may stay until you add it again.

Readings, recordings and saved data are unchanged.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.16.2`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. Existing backups, accounts, progress and recordings still work.
