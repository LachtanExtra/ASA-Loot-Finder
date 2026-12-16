# ASA Loot Lookup

Find where any ARK: Survival Ascended item drops. Look up an item to see every supply drop, cave crate, boss, creature and mission that can give it, with the drop chance, quality, blueprint chance and maps for each.

**[Open ASA Loot Lookup](https://lachtanextra.github.io/ASA-Loot-Finder/)**

Loot data comes from [Beacon](https://usebeacon.app). The page checks for new data up to twice a day and falls back to the snapshot in `data.js` when offline. It also accepts a server's `Game.ini`, to show custom loot instead of the official tables.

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

## Run it locally

Open `index.html` in a browser, or serve the folder to get the install button and offline mode too:

```
python -m http.server 8765
```

## Host your own copy

Fork the repository, then choose **Settings → Pages → Build and deployment → Source: GitHub Actions**. Every push to `main` deploys the site, and players get the new version on their next visit (installed copies too). Update the site address in the `og:` tags in `index.html` to match yours.

## Default server settings

Players can enter their own server's loot quality multipliers and difficulty on the page. The starting values are set near the top of `app.js`:

```js
const SERVER_QM = 1, SERVER_FQ = 1;
const SERVER_DIFF = 5;
```

`SERVER_QM` is `SupplyCrateLootQualityMultiplier`, `SERVER_FQ` is `FishingLootQualityMultiplier` and `SERVER_DIFF` is the difficulty value (5 on official servers).

## Quality formula

```
final quality = entry quality × difficulty factor × (m + (m − 1) × 0.2) × server multiplier
difficulty factor = 0.75 + 1.75 × (difficulty − 0.5) ÷ 4.5
```

`m` is the crate's own quality multiplier, and the difficulty factor is 2.5 at the official difficulty of 5. The server multiplier is `FishingLootQualityMultiplier` for fishing and `SupplyCrateLootQualityMultiplier` for everything else.

| Tier | Starts at |
| --- | --- |
| Primitive | 0.5 |
| Ramshackle | 3 |
| Apprentice | 5 |
| Journeyman | 8.7 |
| Mastercraft | 12.5 |
| Ascendant | 20 |
| Ascendant (high), this page's own label for possible overcaps | 40 |

Beacon's official tables store the tier reached at difficulty 5 rather than the exact quality, so other settings are scaled from the start of that tier. Server overrides use their exact values. Overcapping (a stat going so high that it wraps around to a low value) isn't modelled: the label only marks where it becomes a risk.

## Notes

- Beacon doesn't list Dragontopia's element vein rewards (the source of Alchemy gear) yet, so `withExtras` in `app.js` adds them from [Obelisk](https://obelisk-ark.com/en/loot/dragontopia/)'s read of the game files. Each one steps aside once Beacon has a crate with the same class.
- Creature drops get their maps from Beacon's creature list, matched by name in `app.js`. If a new drop shows "Any map where it spawns" but belongs to specific maps, its label isn't a creature name: add it to `DROP_CREATURES`.
- `tools/update-data.mjs` contains a copy of the Beacon conversion in `app.js`; change both together.

## Credits

Loot data from [Beacon](https://usebeacon.app) by Thom McGrath. Dragontopia element vein rewards from [Obelisk](https://obelisk-ark.com/en/loot/dragontopia/).

This is an unofficial fan-made tool, not affiliated with or endorsed by Studio Wildcard or Snail Games.
