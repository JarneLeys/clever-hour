import type { Day } from "../../shared/days";
import type { RankedGame } from "../../shared/games";
import { weekStart, type Board, type BoardRow, type Range, type Standing } from "../../shared/ranking";

export const TOP = 100;
const AROUND = 3;

type Line = Omit<BoardRow, "name">;
const cache = new Map<string, { until: number; rows: Line[] }>();
export const clearCache = () => cache.clear();

/** Everybody on this board, best first. */
async function lines(db: D1Database, game: RankedGame | "all", range: Range, today: Day): Promise<Line[]> {
  const from = range === "today" ? today : range === "week" ? weekStart(today) : "";
  const { results } = await db
    .prepare(
      `SELECT r.player_id AS id, r.game, SUM(r.points) AS points, MAX(r.score) AS score
       FROM results r JOIN players p ON p.id = r.player_id AND p.hidden = 0
       WHERE r.day >= ?1 AND r.day <= ?2 AND (?3 = 'all' OR r.game = ?3) GROUP BY r.player_id, r.game`,
    )
    .bind(from, today, game)
    .all<{ id: number; game: RankedGame; points: number; score: number }>();

  const exact = game !== "all" && range === "today";
  const players = new Map<number, Line>();
  for (const r of results) {
    const line = players.get(r.id) ?? { rank: 0, id: r.id, points: 0, score: exact ? r.score : null, parts: {} };
    line.points += r.points;
    if (game === "all") line.parts[r.game] = r.points;
    players.set(r.id, line);
  }
  // One game on one day: the exact score decides, because two players can have equal points.
  const value = (l: Line) => (exact ? l.score! : l.points);
  const rows = [...players.values()].sort((a, b) => value(b) - value(a) || a.id - b.id);
  rows.forEach((row, i) => (row.rank = i && value(rows[i - 1]) === value(row) ? rows[i - 1].rank : i + 1));
  return rows;
}

export async function board(db: D1Database, game: RankedGame | "all", range: Range, today: Day, me: number | null, now: number): Promise<Board> {
  const key = `${game}/${range}/${today}`;
  let hit = cache.get(key);
  if (!hit || hit.until < now) {
    hit = { until: now + (range === "all" ? 60_000 : 10_000), rows: await lines(db, game, range, today) };
    if (cache.size > 200) cache.clear();
    cache.set(key, hit);
  }
  const { rows } = hit;
  const mine = me === null ? -1 : rows.findIndex((r) => r.id === me);
  const top = rows.slice(0, TOP);
  const near = mine >= TOP ? rows.slice(Math.max(TOP, mine - AROUND), mine + AROUND + 1) : [];
  const ids = [...new Set([...top, ...near].map((r) => r.id))];
  const names = new Map<number, string>();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT id, name FROM players WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ id: number; name: string }>();
    results.forEach((p) => names.set(p.id, p.name));
  }
  const show = (r: Line): BoardRow => ({ ...r, name: names.get(r.id) ?? "Player" });
  return { rows: top.map(show), around: near.map(show), me: mine >= 0 ? show(rows[mine]) : null, players: rows.length };
}

/** Where one player stands in each game of a day. */
export async function standings(db: D1Database, day: Day, me: number): Promise<Record<string, Standing>> {
  const { results } = await db
    .prepare(
      `SELECT m.game, COUNT(*) AS players, SUM(r.score > m.score) + 1 AS rank
       FROM results m JOIN results r ON r.day = m.day AND r.game = m.game
       JOIN players p ON p.id = r.player_id AND (p.hidden = 0 OR p.id = m.player_id)
       WHERE m.player_id = ? AND m.day = ? GROUP BY m.game`,
    )
    .bind(me, day)
    .all<Standing & { game: string }>();
  return Object.fromEntries(results.map(({ game, rank, players }) => [game, { rank, players }]));
}
