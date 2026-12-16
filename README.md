# ASA Loot Lookup

Look up any ARK: Survival Ascended item and see every supply drop, cave crate, boss, creature and mission that can give it: chance per crate, final quality (crate multiplier × item pool × server multiplier), blueprint chance, maps and where to find each source.

Loot data comes from [Beacon](https://usebeacon.app). The page downloads Beacon's latest data itself (at most twice a day per player) and falls back to the snapshot in `data.js` when offline.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page |
| `app.js` | Search, filters, rendering, Beacon and Game.ini loaders |
| `engine.js` | Loot probability maths |
| `data.js` | Built-in Beacon snapshot (refreshed daily by the workflow) |
| `sw.js`, `manifest.webmanifest`, `icon*` | Installable app and offline support |
| `tools/update-data.mjs` | Rebuilds `data.js` from Beacon (`node tools/update-data.mjs`) |
| `.github/workflows/deploy.yml` | Publishes to GitHub Pages on every push, and refreshes the snapshot daily |

## One-time setup

1. Create a new repository on GitHub (for example `asa-loot-lookup`).
2. Push these files to its `main` branch:
   ```
   git init
   git add .
   git commit -m "ASA Loot Lookup"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/asa-loot-lookup.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Open the **Actions** tab and re-run the first "Deploy site" run if it failed before step 3. The site appears at `https://YOUR-NAME.github.io/asa-loot-lookup/`.

## Making updates

Edit, commit, push. Every push to `main` redeploys the site within a minute or two, and players get the new version on their next visit (installed copies too).

## Server settings

The default quality multipliers players see are set near the top of `app.js`:

```js
const SERVER_QM = 1.5, SERVER_FQ = 3;
```

`SERVER_QM` is `SupplyCrateLootQualityMultiplier`, `SERVER_FQ` is `FishingLootQualityMultiplier`.

## Notes

- Beacon doesn't list Dragontopia's element vein rewards (the source of Alchemy gear) yet, so `withExtras` in `app.js` adds them from [Obelisk](https://obelisk-ark.com/en/loot/dragontopia/)'s read of the game files. Each one steps aside once Beacon has a crate with the same class.
- Creature drops get their maps from Beacon's creature list, matched by name in `app.js`. If a new drop shows "Any map where it spawns" but belongs to specific maps, its label isn't a creature name: add it to `DROP_CREATURES`.
- `tools/update-data.mjs` contains a copy of the Beacon conversion in `app.js`; change both together.
- Opening `index.html` straight from disk works, but the app install button and offline mode only appear when it is served from a website.
