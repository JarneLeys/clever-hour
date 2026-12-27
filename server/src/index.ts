import type { Day } from "../../shared/days";
import { rankedOn, RANKED, type RankedGame } from "../../shared/games";
import { isActiveDay, pointsFor, type Range } from "../../shared/ranking";
import { board, clearCache, standings } from "./board";
import { scoreOf, warmUp } from "./check";
import { forget, fromGoogle, hash, hasGoogle, merge, newCode, newSession, playerByCode, readTicket, toGoogle, useTicket, type LoginEnv } from "./login";
import { checkName } from "./names";

interface Limit { limit(options: { key: string }): Promise<{ success: boolean }> }
interface Env extends LoginEnv {
  JOIN_LIMIT?: Limit;
  CALL_LIMIT?: Limit;
}

warmUp();

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, x-now",
  "access-control-max-age": "86400",
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...CORS, "cache-control": "no-store" } });
class Refused extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

async function playerOf(request: Request, env: Env): Promise<number | null> {
  const token = request.headers.get("authorization")?.match(/^Bearer (\d{1,12})\.([\w-]{20,80})$/);
  if (!token) return null;
  const row = await env.DB.prepare(`SELECT player_id FROM sessions WHERE secret_hash = ?`).bind(await hash(token[2])).first<{ player_id: number }>();
  return row?.player_id ?? null;
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 60_000) throw new Refused(413, "too-large");
  try {
    const body = JSON.parse(text);
    if (typeof body === "object" && body !== null) return body;
  } catch { /* falls through */ }
  throw new Refused(400, "bad-json");
}

const dayOf = (value: unknown): Day => {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new Refused(400, "bad-day");
  return value;
};

/** Checks a nickname and that nobody else has it. */
async function freeName(db: D1Database, input: unknown, me: number | null): Promise<string> {
  const name = checkName(input);
  if (!name) throw new Refused(422, "bad-name");
  if (await db.prepare(`SELECT 1 FROM players WHERE name = ? COLLATE NOCASE AND id IS NOT ?`).bind(name, me).first()) throw new Refused(409, "name-taken");
  return name;
}

async function newPlayer(db: D1Database, name: string, now: number): Promise<number> {
  const row = await db.prepare(`INSERT INTO players (secret_hash, name, created_at) VALUES ('', ?, ?) RETURNING id`).bind(name, now).first<{ id: number }>();
  return row!.id;
}

/** What a device needs to act as this player, and which ways back the player has. */
async function signIn(db: D1Database, id: number, now: number) {
  return { secret: await newSession(db, id, now), ...(await profile(db, id)) };
}
async function profile(db: D1Database, id: number) {
  const [player, logins] = await Promise.all([
    db.prepare(`SELECT name FROM players WHERE id = ?`).bind(id).first<{ name: string }>(),
    db.prepare(`SELECT provider FROM logins WHERE player_id = ?`).bind(id).all<{ provider: string }>(),
  ]);
  return { id, name: player!.name, logins: logins.results.map((l) => l.provider) };
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const now = env.TEST && request.headers.get("x-now") ? Number(request.headers.get("x-now")) : Date.now();
  const path = `${request.method} ${url.pathname}`;
  if (path === "GET /v1/health") return reply({ ok: true });
  if (path === "GET /v1/options") return reply({ google: hasGoogle(env) });

  // The address is only used as a key for the limiter and is never stored.
  const caller = request.headers.get("cf-connecting-ip") ?? "local";
  if (!env.TEST && env.CALL_LIMIT && !(await env.CALL_LIMIT.limit({ key: caller })).success) throw new Refused(429, "slow-down");

  if (path === "POST /v1/players") {
    if (!env.TEST && env.JOIN_LIMIT && !(await env.JOIN_LIMIT.limit({ key: caller })).success) throw new Refused(429, "slow-down");
    const name = await freeName(env.DB, (await bodyOf(request)).name, null);
    return reply(await signIn(env.DB, await newPlayer(env.DB, name, now), now), 201);
  }
  if (path === "GET /v1/login/google") return toGoogle(url, env, now);
  if (path === "GET /v1/login/google/back") return fromGoogle(url, env, now);

  const me = await playerOf(request, env);

  if (path === "GET /v1/board") {
    const game = url.searchParams.get("game") ?? "all";
    const range = url.searchParams.get("range") ?? "today";
    const day = dayOf(url.searchParams.get("day"));
    if (!(game === "all" || game in RANKED) || !["today", "week", "all"].includes(range)) throw new Refused(400, "bad-board");
    if (!isActiveDay(day, now)) throw new Refused(400, "bad-day");
    return reply(await board(env.DB, game as RankedGame | "all", range as Range, day, me, now));
  }

  if (path === "POST /v1/login/code") {
    if (!env.TEST && env.JOIN_LIMIT && !(await env.JOIN_LIMIT.limit({ key: caller })).success) throw new Refused(429, "slow-down");
    const player = await playerByCode(env.DB, (await bodyOf(request)).code);
    if (player === null) throw new Refused(422, "bad-code");
    if (me !== null) await merge(env.DB, me, player);
    return reply(await signIn(env.DB, player, now));
  }
  if (path === "POST /v1/login/google") {
    const body = await bodyOf(request);
    const ticket = await readTicket(env.DB, body.ticket, body.verifier, now);
    if (!ticket) throw new Refused(422, "bad-ticket");
    let player = ticket.player ?? me;
    if (player === null) {
      // New here: the app asks for a nickname and calls again with the same ticket.
      if (body.name === undefined) return reply({ needsName: true });
      player = await newPlayer(env.DB, await freeName(env.DB, body.name, null), now);
    }
    if (me !== null) await merge(env.DB, me, player);
    await useTicket(env.DB, ticket, player, now);
    return reply(await signIn(env.DB, player, now));
  }

  if (me === null) throw new Refused(401, "unknown-player");

  switch (path) {
    case "POST /v1/results": {
      const body = await bodyOf(request);
      const day = dayOf(body.day);
      if (!isActiveDay(day, now)) throw new Refused(409, "day-closed");
      if (!rankedOn(day).includes(body.game as RankedGame)) throw new Refused(400, "bad-game");
      const score = scoreOf(body.game as RankedGame, day, body.proof);
      if (score === null) throw new Refused(422, "impossible");
      // The first attempt counts. Sending it again changes nothing.
      const { meta } = await env.DB.prepare(`INSERT INTO results (player_id, day, game, score, points, proof, received_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
        .bind(me, day, body.game, score, pointsFor(body.game as RankedGame, score), JSON.stringify(body.proof), now).run();
      if (meta.changes) clearCache();
      return reply({ standings: await standings(env.DB, day, me) });
    }
    case "GET /v1/standings":
      return reply({ standings: await standings(env.DB, dayOf(url.searchParams.get("day")), me) });
    case "GET /v1/me":
      return reply(await profile(env.DB, me));
    case "PATCH /v1/me": {
      const name = await freeName(env.DB, (await bodyOf(request)).name, me);
      await env.DB.batch([
        env.DB.prepare(`UPDATE players SET name = ? WHERE id = ?`).bind(name, me),
        env.DB.prepare(`DELETE FROM reports WHERE player_id = ?`).bind(me),
      ]);
      return reply({ name });
    }
    case "GET /v1/me/results": {
      // For a new device: everything this player finished, newest first.
      const { results } = await env.DB.prepare(`SELECT day, game, proof, received_at AS at FROM results WHERE player_id = ? ORDER BY day DESC LIMIT 1600`).bind(me).all<{ day: string; game: string; proof: string; at: number }>();
      return reply({ results: results.map((r) => ({ ...r, proof: JSON.parse(r.proof) })) });
    }
    case "POST /v1/me/code":
      return reply({ code: await newCode(env.DB, me, now) });
    case "DELETE /v1/session": {
      const secret = request.headers.get("authorization")!.split(".")[1];
      await env.DB.prepare(`DELETE FROM sessions WHERE secret_hash = ?`).bind(await hash(secret)).run();
      return reply({ signedOut: true });
    }
    case "DELETE /v1/me":
      await env.DB.batch(forget(env.DB, me));
      clearCache();
      return reply({ deleted: true });
    case "POST /v1/reports": {
      const id = (await bodyOf(request)).id;
      const player = Number.isInteger(id) ? await env.DB.prepare(`SELECT name FROM players WHERE id = ?`).bind(id).first<{ name: string }>() : null;
      if (!player || id === me) throw new Refused(400, "bad-player");
      await env.DB.prepare(`INSERT INTO reports (player_id, reporter_id, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`).bind(id, me, player.name, now).run();
      // Three reports replace the name; the score stays.
      await env.DB.prepare(`UPDATE players SET name = 'Player ' || id WHERE id = ?1 AND (SELECT COUNT(*) FROM reports WHERE player_id = ?1) >= 3`).bind(id).run();
      return reply({ reported: true });
    }
  }
  throw new Refused(404, "not-found");
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof Refused) return reply({ error: error.code }, error.status);
      console.error(error);
      return reply({ error: "server" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
