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
npm run content   # rebuild the word data after editing content/sources
```

The app name and game names live in `app/src/config/app.ts` (the Android label is in `app/capacitor.config.json` and `app/android/app/src/main/res/values/strings.xml`). All interface text lives in `app/src/i18n/en.ts`.

`shared/data/five-solutions.json` is append-only. Never reorder it, or past days get a different word.

iPhone uses the web version in `site/dist/play`, added to the Home Screen. `node test/web.mjs webkit` plays it in Safari's engine.

## Releases

Every push to `main` runs the tests, builds a signed APK, publishes it as a release and updates the download page.
It needs the repository secret `SIGNING_KEY` and **Settings > Pages > Source: GitHub Actions**.
