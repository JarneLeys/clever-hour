import type { Day } from "../../shared/days";
import { rankedOn, RANKED, type RankedGame } from "../../shared/games";
import { isActiveDay, type Range } from "../../shared/ranking";
import { board, clearCache, closeDays, standings } from "./board";
import { scoreOf, warmUp } from "./check";
import { checkName } from "./names";

interface Limit { limit(options: { key: string }): Promise<{ success: boolean }> }
interface Env {
  DB: D1Database;
  JOIN_LIMIT?: Limit;
  CALL_LIMIT?: Limit;
  /** Only in the test environment: lets tests choose the time. */
  TEST?: string;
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

const hash = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function playerOf(request: Request, env: Env): Promise<number | null> {
  const token = request.headers.get("authorization")?.match(/^Bearer (\d{1,12})\.([\w-]{20,80})$/);
  if (!token) return null;
  const row = await env.DB.prepare(`SELECT id FROM players WHERE id = ? AND secret_hash = ?`).bind(Number(token[1]), await hash(token[2])).first<{ id: number }>();
  return row?.id ?? null;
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

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const now = env.TEST && request.headers.get("x-now") ? Number(request.headers.get("x-now")) : Date.now();
  const path = `${request.method} ${url.pathname}`;
  if (path === "GET /v1/health") return reply({ ok: true });

  // The address is only used as a key for the limiter and is never stored.
  const caller = request.headers.get("cf-connecting-ip") ?? "local";
  if (!env.TEST && env.CALL_LIMIT && !(await env.CALL_LIMIT.limit({ key: caller })).success) throw new Refused(429, "slow-down");

  if (path === "POST /v1/players") {
    if (!env.TEST && env.JOIN_LIMIT && !(await env.JOIN_LIMIT.limit({ key: caller })).success) throw new Refused(429, "slow-down");
    const name = checkName((await bodyOf(request)).name);
    if (!name) throw new Refused(422, "bad-name");
    const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
    const row = await env.DB.prepare(`INSERT INTO players (secret_hash, name, created_at) VALUES (?, ?, ?) RETURNING id`).bind(await hash(secret), name, now).first<{ id: number }>();
    return reply({ id: row!.id, secret, name }, 201);
  }

  const me = await playerOf(request, env);

  if (path === "GET /v1/board") {
    const game = url.searchParams.get("game") ?? "all";
    const range = url.searchParams.get("range") ?? "today";
    const day = dayOf(url.searchParams.get("day"));
    if (!(game === "all" || game in RANKED) || !["today", "week", "all"].includes(range)) throw new Refused(400, "bad-board");
    if (!isActiveDay(day, now)) throw new Refused(400, "bad-day");
    return reply(await board(env.DB, game as RankedGame | "all", range as Range, day, me, now));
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
      const { meta } = await env.DB.prepare(`INSERT INTO results (player_id, day, game, score, proof, received_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
        .bind(me, day, body.game, score, JSON.stringify(body.proof), now).run();
      if (meta.changes) clearCache();
      return reply({ standings: await standings(env.DB, day, me, now) });
    }
    case "GET /v1/standings":
      return reply({ standings: await standings(env.DB, dayOf(url.searchParams.get("day")), me, now) });
    case "PATCH /v1/me": {
      const name = checkName((await bodyOf(request)).name);
      if (!name) throw new Refused(422, "bad-name");
      await env.DB.batch([
        env.DB.prepare(`UPDATE players SET name = ? WHERE id = ?`).bind(name, me),
        env.DB.prepare(`DELETE FROM reports WHERE player_id = ?`).bind(me),
      ]);
      return reply({ name });
    }
    case "DELETE /v1/me":
      await env.DB.batch(
        ["DELETE FROM results WHERE player_id = ?", "DELETE FROM totals WHERE player_id = ?", "DELETE FROM reports WHERE player_id = ?1 OR reporter_id = ?1", "DELETE FROM players WHERE id = ?"].map((sql) => env.DB.prepare(sql).bind(me)),
      );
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
    case "POST /v1/close":
      if (env.TEST) return reply({ days: await closeDays(env.DB, now) });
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
  async scheduled(_, env) {
    await closeDays(env.DB, Date.now());
  },
} satisfies ExportedHandler<Env>;
