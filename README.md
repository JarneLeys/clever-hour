# Clever Hour

A fresh set of small daily games for Android and iPhone. Same day, same puzzles, for everyone. Works offline.

Download: https://jarneleys.github.io/clever-hour/

## Layout

- `app/` – the app: TypeScript, Preact, Vite, packaged for Android with Capacitor
- `shared/` – game rules, days and streak, without any UI, so a server can reuse them
- `content/` – sources and scripts that build and validate the puzzle data
- `server/` – the ranking: a Cloudflare Worker with a D1 database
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

- **On This Day**: `content/sources/on-this-day.txt`, one block for each of the 366 dates, compared with English Wikipedia.
- **Deep Cut**: `content/sources/deep-cut.txt` and `deep-cut-base.txt`. Rarity is an estimate from the order of the answers.
- **Five**: `content/sources/five-picks.txt`.
- **Solitaire**: seeds proven solvable by `content/scripts/solve-klondike.c`. The tests replay all solutions with the app's own rules.

To add a game, build a module in `app/src/games` and add it to `registry.ts`.

iPhone uses the web version in `site/dist/play`, added to the Home Screen. `node test/web.mjs webkit` plays it in Safari's engine.

## Ranking

The app sends what the player did (guesses, answers, moves), never a score. The server plays it again with the rules in `shared/` and stores the result.
The rules for top % and the three boards are in `shared/ranking.ts` and `server/src/board.ts`. Days close 48 hours after they end in UTC; a nightly job then adds them to the all-time sums.

```
cd server
npm install
npm test          # starts the test environment on this computer and simulates players
npm run dev       # test environment on port 8787
cd ../app && VITE_API=http://127.0.0.1:8787 npm run dev
```

Going online: add the repository secrets `CLOUDFLARE_API_TOKEN` (permissions: Workers Scripts Edit and D1 Edit) and `CLOUDFLARE_ACCOUNT_ID`. The next push creates the database, applies the migrations and deploys. The address reaches the apps through `version.json`. Without these secrets the app says the ranking is not online yet.

To hide a suspicious player: `npx wrangler d1 execute DB --remote --command "UPDATE players SET hidden = 1 WHERE id = 123"`.

## Releases

Every push to `main` runs the tests, builds a signed APK, publishes it as a release and updates the download page.
It needs the repository secret `SIGNING_KEY` and **Settings > Pages > Source: GitHub Actions**.
