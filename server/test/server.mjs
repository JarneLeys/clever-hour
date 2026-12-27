// Starts the test environment on this computer and simulates players. Usage: npm test
import { spawn, execSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";

const store = mkdtempSync(join(tmpdir(), "clever-hour-"));
const quiet = { env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: "pipe" };
execSync(`npx wrangler d1 migrations apply DB --env test --local --persist-to ${store}`, quiet);
const server = spawn("npx", ["wrangler", "dev", "--env", "test", "--port", "8791", "--persist-to", store], { ...quiet, detached: true });
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));

const read = (p) => JSON.parse(readFileSync(new URL(`../../shared/data/${p}.json`, import.meta.url)));
const words = read("five-solutions"), cuts = read("deep-cut"), facts = read("on-this-day");
const FIRST = Date.UTC(2026, 11, 27);
const dayAt = (n) => new Date(FIRST + n * 864e5).toISOString().slice(0, 10);
const noon = (n) => FIRST + n * 864e5 + 12 * 36e5;
let clock = noon(0);
let failed = 0;
const check = (name, good, more = "") => { console.log(good ? "PASS" : "FAIL", name, good ? "" : more); if (!good) failed++; };
const call = async (method, path, body, player) => {
  const r = await fetch(`http://127.0.0.1:8791/v1${path}`, { method, body: body && JSON.stringify(body), headers: { "x-now": String(clock), ...(player ? { authorization: `Bearer ${player.id}.${player.secret}` } : {}) } });
  return { status: r.status, ...(await r.json()) };
};
const near = (a, b) => Math.abs(a - b) < 1e-6;

try {
  for (let i = 0; ; i++) {
    try { if ((await fetch("http://127.0.0.1:8791/v1/health")).ok) break; } catch { /* starting */ }
    if (i > 120) throw new Error(`Server did not start\n${log}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  const join = async (name) => call("POST", "/players", { name });
  const ann = await join("Ann"), bob = await join("Bob B."), cat = await join("Zoë");
  check("players join", ann.status === 201 && cat.name === "Zoë");
  for (const bad of ["x", "a very long nickname", "f u c k", "<b>hi</b>", "", 5]) check(`name refused: ${bad}`, (await join(bad)).status === 422);

  const word = words[0], others = words.filter((w) => w !== word);
  const five = (n) => ({ guesses: [...others.slice(0, n - 1), word] });
  const send = (player, game, proof, day = 0) => call("POST", "/results", { day: dayAt(day), game, proof }, player);

  let r = await send(ann, "five", five(3));
  check("one player", r.standings.five.rank === 1 && r.standings.five.players === 1 && r.standings.five.top === 50, JSON.stringify(r));
  r = await send(bob, "five", five(3));
  check("a tie gives the same top %", r.standings.five.rank === 1 && r.standings.five.top === 50);
  r = await send(cat, "five", { guesses: others.slice(0, 6) });
  check("not solved comes last", r.standings.five.rank === 3 && near(r.standings.five.top, (2.5 / 3) * 100));
  r = await send(ann, "five", five(1));
  check("only the first attempt counts", near(r.standings.five.top, 100 / 3), JSON.stringify(r));
  check("wrong secret", (await call("POST", "/results", { day: dayAt(0), game: "five", proof: five(2) }, { ...ann, secret: "x".repeat(32) })).status === 401);

  check("unfinished Five", (await send(ann, "five", { guesses: others.slice(0, 2) }, 1)).status === 422);
  check("word outside the list", (await send(ann, "five", { guesses: ["zzzzz", words[1]] }, 1)).status === 422);
  check("day in the future", (await send(ann, "five", { guesses: [words[5]] }, 5)).status === 409);
  check("tomorrow already runs somewhere", (await send(ann, "five", { guesses: [words[1]] }, 1)).status === 200);
  check("bad day", (await call("POST", "/results", { day: "2026-02-31", game: "five", proof: {} }, ann)).status === 400);
  check("year outside the slider", (await send(ann, "on-this-day", { guess: 2300 })).status === 422);

  const fact = facts["12-27"].y;
  r = await send(bob, "on-this-day", { guess: fact });
  const prompts = cuts.days[0].map((i) => cuts.prompts[i]);
  const rarest = prompts.map((p) => p.a[p.a.length - 1][0].split("|")[0]);
  await send(bob, "deep-cut", { answers: rarest });
  await send(ann, "deep-cut", { answers: rarest.map((a, i) => (i ? "" : a)) });
  check("missing answers", (await send(cat, "deep-cut", { answers: ["x"] })).status === 422);

  // A real solution for Solitaire, through the solver's moves.
  const line = gunzipSync(readFileSync(new URL("../../content/sources/solitaire-solutions.txt.gz", import.meta.url))).toString().split("\n")[0].trim().split(" ");
  const solved = await solve(line);
  check("impossibly fast", (await send(bob, "solitaire", { log: solved, ms: 900, quit: false })).status === 422);
  check("illegal move", (await send(bob, "solitaire", { log: ["w:f"], ms: 9e4, quit: true })).status === 422);
  check("not finished", (await send(bob, "solitaire", { log: ["d"], ms: 9e4, quit: false })).status === 422);
  r = await send(bob, "solitaire", { log: solved, ms: 240_000, quit: false });
  check("solved Solitaire", r.standings?.solitaire?.rank === 1, JSON.stringify(r).slice(0, 200));

  let b = await call("GET", `/board?game=all&range=today&day=${dayAt(0)}`, null, ann);
  // Bob: five 1/3, facts 1/2, deep cut 1/4 (0.5/2), solitaire 1/2. Ann: 1/3, 100, 3/4, 100.
  check("daily average, unfinished games count as 100%", b.rows[0].name === "Bob B." && near(b.rows[0].top, (100 / 3 + 50 + 25 + 50) / 4) && near(b.me.top, (100 / 3 + 100 + 75 + 100) / 4), JSON.stringify(b));
  b = await call("GET", `/board?game=five&range=today&day=${dayAt(0)}`);
  check("board of one game, without joining", b.players === 3 && b.me === null && b.rows[0].score === 4 && b.rows[2].score === 0 && b.rows[1].rank === 1 && b.rows[2].rank === 3, JSON.stringify(b));

  // More than 100 players: top 100 plus me and my neighbors.
  const crowd = [];
  for (let i = 0; i < 130; i++) crowd.push(await join(`Bot ${i}`));
  const guess = (i) => (fact - i >= 1600 ? fact - i : fact + i);
  await Promise.all(crowd.map((p, i) => send(p, "on-this-day", { guess: guess(i) })));
  b = await call("GET", `/board?game=on-this-day&range=today&day=${dayAt(0)}`, null, crowd[125]);
  check("top 100 plus the players around me", b.rows.length === 100 && b.players === 131 && b.around.some((x) => x.id === crowd[125].id) && b.around.length <= 7 && b.me.id === crowd[125].id, JSON.stringify(b.around));
  r = await call("GET", `/standings?day=${dayAt(0)}`, null, crowd[0]);
  check("top % with a crowd", r.standings["on-this-day"].rank === 1 && near(r.standings["on-this-day"].top, (1 / 131) * 100), JSON.stringify(r));

  // A week: Ann plays Monday to Wednesday, Bob only Monday.
  clock = noon(1); await send(bob, "five", { guesses: [words[40], words[1]] }, 1);
  clock = noon(2); await send(ann, "five", { guesses: [words[2]] }, 2);
  clock = noon(3); await send(ann, "five", { guesses: [words[3]] }, 3);
  b = await call("GET", `/board?game=five&range=week&day=${dayAt(3)}`, null, bob);
  const annRow = b.rows.find((x) => x.name === "Ann"), bobRow = b.rows.find((x) => x.name === "Bob B.");
  check("missed days in the week count as 100%", near(annRow.top, (25 + 50 + 50) / 3) && near(bobRow.top, (75 + 200) / 3), JSON.stringify(b.rows));

  // Closing days: provisional until 48 hours after the day ends in UTC, then stored once.
  clock = FIRST + 3 * 864e5 - 1000;
  check("late result within 48 hours", (await send(cat, "on-this-day", { guess: 1700 })).status === 200);
  check("nothing closes too early", (await call("POST", "/close", {}, ann)).days.length === 0);
  clock = FIRST + 3 * 864e5 + 1000;
  check("too late", (await send(cat, "deep-cut", { answers: rarest })).status === 409);
  check("day closes", (await call("POST", "/close", {}, ann)).days.join() === dayAt(0));
  check("day closes only once", (await call("POST", "/close", {}, ann)).days.length === 0);

  for (let n = 4; n < 9; n++) { clock = noon(n); await send(ann, "five", { guesses: [words[n]] }, n); await send(bob, "five", { guesses: [words[40], words[n]] }, n); if (n % 2) await call("POST", "/close", {}, ann); }
  b = await call("GET", `/board?game=five&range=all&day=${dayAt(8)}`, null, ann);
  // Ann played 9 days: 1/3, 25, 50, 50 and five times 25. Bob played 7: 1/3, 75 and five times 75.
  check("all time needs 7 days and skips missed ones", b.rows.length === 2 && near(b.rows[0].top, (100 / 3 + 25 + 100 + 125) / 9) && b.rows[0].days === 9 && near(b.rows[1].top, (100 / 3 + 75 * 6) / 7) && b.rows[1].days === 7, JSON.stringify(b.rows));

  check("rename", (await call("PATCH", "/me", { name: "Anna" }, ann)).name === "Anna");
  for (const p of crowd.slice(0, 3)) await call("POST", "/reports", { id: bob.id }, p);
  await call("POST", "/reports", { id: bob.id }, crowd[0]);
  b = await call("GET", `/board?game=five&range=today&day=${dayAt(8)}`, null, bob);
  check("three reports replace a name", b.me.name === `Player ${bob.id}`, JSON.stringify(b.me));
  check("delete everything", (await call("DELETE", "/me", null, bob)).deleted && (await call("GET", `/standings?day=${dayAt(8)}`, null, bob)).status === 401);
  b = await call("GET", `/board?game=five&range=all&day=${dayAt(8)}`);
  check("deleted player is gone", b.rows.every((x) => x.id !== bob.id));
} catch (error) {
  console.log(error); console.log(log.slice(-1500)); failed++;
} finally {
  process.kill(-server.pid);
}
console.log(failed ? `${failed} failed` : "All server tests passed");
process.exit(failed ? 1 : 0);

async function solve([seed, ...steps]) {
  // Same rules as shared/solitaire.ts, loaded through a tiny bundle.
  const { build } = await import("esbuild");
  const out = join(store, "solitaire.mjs");
  await build({ entryPoints: [new URL("../../shared/solitaire.ts", import.meta.url).pathname], bundle: true, format: "esm", outfile: out });
  const s = await import(out);
  let game = s.newGame(Number(seed));
  const log = [];
  const go = (m) => { const n = s.step(game, m); if (!n) throw new Error(m); game = n; log.push(m); };
  for (const entry of steps) {
    const [kind, card, to] = entry.split(".").map(Number);
    if (kind < 2) { while (game.table.waste.at(-1) !== card) go("d"); go(kind ? `w:${to}` : "w:f"); }
    else if (kind === 2) go(`${to}:f`);
    else { const from = game.table.columns.findIndex((c) => c.cards.includes(card)); const { cards } = game.table.columns[from]; go(`${from}:${to}:${cards.length - cards.indexOf(card)}`); }
  }
  return log;
}
