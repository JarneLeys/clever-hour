// Starts the test environment on this computer and simulates players. Usage: npm test
import { spawn, execSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const store = mkdtempSync(join(tmpdir(), "clever-hour-"));
const quiet = { env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: "pipe" };
execSync(`npx wrangler d1 migrations apply DB --env test --local --persist-to ${store}`, quiet);
const server = spawn("npx", ["wrangler", "dev", "--env", "test", "--port", "8791", "--persist-to", store], { ...quiet, detached: true });
// Stands in for Google: the code is the account.
const google = createServer((request, response) => {
  let body = "";
  request.on("data", (d) => (body += d)).on("end", () => {
    const form = new URLSearchParams(body);
    if (form.get("code") === "bad") return response.writeHead(400).end("{}");
    const claims = { iss: "https://accounts.google.com", aud: form.get("code") === "other-app" ? "someone-else" : form.get("client_id"), sub: form.get("code") };
    response.end(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x` }));
  });
}).listen(8799, "127.0.0.1");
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
  check("one player", r.standings.five.rank === 1 && r.standings.five.players === 1, JSON.stringify(r));
  r = await send(bob, "five", five(3));
  check("a tie shares the place", r.standings.five.rank === 1 && r.standings.five.players === 2);
  r = await send(cat, "five", { guesses: others.slice(0, 6) });
  check("not solved comes last", r.standings.five.rank === 3);
  r = await send(ann, "five", five(1));
  check("only the first attempt counts", (await call("GET", `/board?game=five&range=today&day=${dayAt(0)}`)).rows[0].score === 4, JSON.stringify(r));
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
  const cut = (n) => Math.round(prompts.slice(0, n).reduce((sum, p) => sum + [10, 25, 40, 60, 80, 100][p.a.at(-1)[1] - 1], 0) / 7);
  const cost = solved.filter((m) => m !== "u").length;
  const cards = Math.max(50, 100 - Math.ceil(Math.max(0, cost - 100) / 2));
  check("all games: the points added up", b.rows[0].name === "Bob B." && b.rows[0].points === 80 + 100 + cut(7) + cards && b.me.points === 80 + cut(1) && b.rows[0].parts.solitaire === cards && b.rows[2].points === 0, JSON.stringify(b));
  b = await call("GET", `/board?game=five&range=today&day=${dayAt(0)}`);
  check("board of one game, without joining", b.players === 3 && b.me === null && b.rows[0].score === 4 && b.rows[0].points === 80 && b.rows[2].score === 0 && b.rows[1].rank === 1 && b.rows[2].rank === 3, JSON.stringify(b));

  // More than 100 players: top 100 plus me and my neighbors.
  const crowd = [];
  for (let i = 0; i < 130; i++) crowd.push(await join(`Bot ${i}`));
  const guess = (i) => (fact - i >= 1600 ? fact - i : fact + i);
  await Promise.all(crowd.map((p, i) => send(p, "on-this-day", { guess: guess(i) })));
  b = await call("GET", `/board?game=on-this-day&range=today&day=${dayAt(0)}`, null, crowd[125]);
  check("top 100 plus the players around me", b.rows.length === 100 && b.players === 131 && b.around.some((x) => x.id === crowd[125].id) && b.around.length <= 7 && b.me.id === crowd[125].id, JSON.stringify(b.around));
  r = await call("GET", `/standings?day=${dayAt(0)}`, null, crowd[0]);
  check("place in a crowd", r.standings["on-this-day"].rank === 1 && r.standings["on-this-day"].players === 131, JSON.stringify(r));

  // A week: Ann plays Monday to Wednesday, Bob only Monday.
  clock = noon(1); await send(bob, "five", { guesses: [words[40], words[1]] }, 1);
  clock = noon(2); await send(ann, "five", { guesses: [words[2]] }, 2);
  clock = noon(3); await send(ann, "five", { guesses: [words[3]] }, 3);
  b = await call("GET", `/board?game=five&range=week&day=${dayAt(3)}`, null, bob);
  const row = (name) => b.rows.find((x) => x.name === name);
  // Day 0 is a Sunday, so the week starts on day 1. Ann: 3 times solved in 1. Bob: once in 2.
  check("a week adds up from Monday", row("Ann").points === 300 && row("Bob B.").points === 90, JSON.stringify(b.rows));
  b = await call("GET", `/board?game=five&range=all&day=${dayAt(3)}`, null, bob);
  check("all time adds up everything", row("Ann").points === 380 && row("Bob B.").points === 170, JSON.stringify(b.rows));
  clock = noon(0);
  b = await call("GET", `/board?game=five&range=week&day=${dayAt(0)}`, null, bob);
  check("first week starts on the first day", row("Ann").points === 80 && b.rows[0].rank === 1);

  clock = FIRST + 3 * 864e5 - 1000;
  check("late result within 48 hours", (await send(cat, "on-this-day", { guess: 1700 })).status === 200);
  clock = FIRST + 3 * 864e5 + 1000;
  check("too late", (await send(cat, "deep-cut", { answers: rarest })).status === 409);

  // Signing in: the same person on a second device.
  clock = noon(5);
  check("name is taken", (await join("ANN")).status === 409);
  const { code } = await call("POST", "/me/code", {}, ann);
  check("login code", /^(\w{4}-){3}\w{4}$/.test(code), code);
  const two = await join("Ann phone 2");
  await send(two, "five", { guesses: [others[0], words[5]] }, 5);
  clock += 1000;
  await send(ann, "five", { guesses: [words[5]] }, 5);
  await send(two, "on-this-day", { guess: 1900 }, 5);
  check("wrong code", (await call("POST", "/login/code", { code: "0000-0000-0000-0000" })).status === 422);
  const again = await call("POST", "/login/code", { code: code.toLowerCase().replaceAll("-", " ") }, two);
  check("sign in with the code", again.id === ann.id && again.name === "Ann" && again.logins.includes("code"), JSON.stringify(again));
  b = await call("GET", `/board?game=all&range=today&day=${dayAt(5)}`, null, again);
  check("two players become one, the first try counts", b.players === 1 && b.rows[0].parts.five === 90 && "on-this-day" in b.rows[0].parts, JSON.stringify(b.rows));
  check("both devices stay signed in", (await call("GET", "/me", null, ann)).id === ann.id && (await call("GET", "/me", null, two)).id === ann.id);
  const mine = (await call("GET", "/me/results", null, again)).results;
  check("results for a new device", mine.length === 7 && mine[0].proof.guess === 1900 || mine[0].proof.guesses, JSON.stringify(mine).slice(0, 300));
  await call("DELETE", "/session", null, again);
  check("sign out only this device", (await call("GET", "/me", null, again)).status === 401 && (await call("GET", "/me", null, ann)).id === ann.id);
  await call("POST", "/me/code", {}, ann);
  check("a new code replaces the old one", (await call("POST", "/login/code", { code })).status === 422);

  // Google, with a stand-in for its server.
  const viaGoogle = async (account, player, name, verifier = "my-verifier") => {
    const challenge = createHash("sha256").update("my-verifier").digest("hex");
    const get = (url) => fetch(url, { redirect: "manual", headers: { "x-now": String(clock) } });
    const start = await get(`http://127.0.0.1:8791/v1/login/google?challenge=${challenge}&to=web`);
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const back = await get(`http://127.0.0.1:8791/v1/login/google/back?${new URLSearchParams({ code: account, state })}`);
    const ticket = back.headers.get("location")?.split("#login=")[1];
    if (!ticket) return { status: back.status, state };
    return { ticket, ...(await call("POST", "/login/google", { ticket, verifier, name }, player)) };
  };
  r = await viaGoogle("g-1");
  check("new Google player needs a name", r.needsName === true, JSON.stringify(r));
  r = await call("POST", "/login/google", { ticket: r.ticket, verifier: "my-verifier", name: "Gina" });
  check("new Google player", r.name === "Gina" && r.logins.join() === "google", JSON.stringify(r));
  const gina = r;
  check("a ticket works once", (await call("POST", "/login/google", { ticket: gina.ticket ?? "x", verifier: "my-verifier" })).status === 422);
  check("same Google account, same player", (await viaGoogle("g-1")).id === gina.id);
  check("ticket without the verifier", (await viaGoogle("g-1", null, undefined, "someone else")).status === 422);
  check("token for another app", (await viaGoogle("other-app")).status === 400);
  check("Google says no", (await viaGoogle("bad")).status === 400);
  const forged = await fetch(`http://127.0.0.1:8791/v1/login/google/back?code=g-1&state=${"a".repeat(64)}.web.${clock + 9e5}.AAAA`, { redirect: "manual", headers: { "x-now": String(clock) } });
  check("forged state", forged.status === 400);
  r = await viaGoogle("g-2", bob);
  check("link Google to an existing player", r.id === bob.id && r.logins.includes("google"), JSON.stringify(r));
  const spare = await join("Spare");
  r = await viaGoogle("g-2", spare);
  check("Google login merges the device's player", r.id === bob.id && (await call("GET", "/me", null, spare)).id === bob.id);
  clock = noon(8);
  await send(bob, "five", { guesses: [words[8]] }, 8);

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
  google.close();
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
