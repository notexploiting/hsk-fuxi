# LuluDu · 鹿鹿读 v0.16.1

The logo is now green, with a dark green in light mode and a light green in dark mode. The home screen icon is dark green on white.

If you added LuluDu to a home screen, the old icon may stay until you add it again. Browsers may show the old logo for up to a day.

Readings, recordings and saved data are unchanged.

## Upgrade

Back up the volume, then set the image in your existing Compose file to `ghcr.io/notexploiting/hsk-fuxi-reader:0.16.1`. Keep the project name, volume and any `FUXI_VOLUME` setting. Run `docker compose pull` and `docker compose up -d --wait`. Existing backups, accounts, progress and recordings still work.
