# Clever Hour

A fresh set of small daily games for Android and iPhone. Same day, same puzzles, for everyone. Works offline.

Download: https://jarneleys.github.io/clever-hour/

## Layout

- `app/` – the app: TypeScript, Preact, Vite, packaged for Android with Capacitor
- `shared/` – game rules, days and streak, without any UI, so a server can reuse them
- `content/` – sources and scripts that build and validate the puzzle data
- `site/` – the download page

## Work on it

```
cd app
npm install
npm run dev       # play in the browser
npm test          # rules, days, streak
npm run check     # types
npm run content   # rebuild and check the puzzle data after editing content/sources
```

The app name and game names live in `app/src/config/app.ts` (the Android label is in `app/capacitor.config.json` and `app/android/app/src/main/res/values/strings.xml`). All interface text lives in `app/src/i18n/en.ts`.

Data in `shared/data` is append-only: never reorder it, or past days get different puzzles.

- **On This Day**: `content/sources/on-this-day.txt`, one block per date. Dates without a block leave the game out that day.
- **Deep Cut**: `content/sources/deep-cut.txt` and `deep-cut-base.txt`. Rarity is an estimate from the order of the answers.
- **Five**: `content/sources/five-picks.txt`.
- **Solitaire**: seeds proven solvable by `content/scripts/solve-klondike.c`. The tests replay all solutions with the app's own rules.

To add a game, build a module in `app/src/games` and add it to `registry.ts`.

iPhone uses the web version in `site/dist/play`, added to the Home Screen. `node test/web.mjs webkit` plays it in Safari's engine.

## Releases

Every push to `main` runs the tests, builds a signed APK, publishes it as a release and updates the download page.
It needs the repository secret `SIGNING_KEY` and **Settings > Pages > Source: GitHub Actions**.
