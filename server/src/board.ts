import { addDays, type Day } from "../../shared/days";
import { rankedOn, type RankedGame } from "../../shared/games";
import { isFinalDay, MIN_DAYS_ALL_TIME, topPercent, weekStart, type Board, type BoardRow, type Range, type Standing } from "../../shared/ranking";

export const TOP = 100;
const AROUND = 3;

/** Top % of every visible result on the given days. */
const TOPS = (days: number) => `
  SELECT r.player_id, r.day, r.game, r.score,
    100.0 * ((RANK() OVER (PARTITION BY r.day, r.game ORDER BY r.score DESC) - 1)
      + COUNT(*) OVER (PARTITION BY r.day, r.game, r.score) / 2.0)
      / COUNT(*) OVER (PARTITION BY r.day, r.game) AS top
  FROM results r JOIN players p ON p.id = r.player_id AND p.hidden = 0
  WHERE r.day IN (${Array(days).fill("?").join(",")})`;

const list = (from: Day, to: Day): Day[] => {
  const days: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
};

interface Line { player_id: number; top: number; score: number | null; days: number }

/** One value per player for this view, best first. */
async function lines(db: D1Database, game: RankedGame | "all", range: Range, today: Day, now: number): Promise<Line[]> {
  if (range === "today") {
    const { results } = await db.prepare(TOPS(1)).bind(today).all<{ player_id: number; game: string; score: number; top: number }>();
    if (game !== "all") return results.filter((r) => r.game === game).map((r) => ({ ...r, days: 1 }));
    return average(results.map((r) => ({ ...r, day: today }))).map((l) => ({ ...l, score: null }));
  }
  if (range === "week") {
    const days = list(weekStart(today), today);
    const { results } = await db.prepare(TOPS(days.length)).bind(...days).all<{ player_id: number; day: Day; game: string; top: number }>();
    const daily = game === "all" ? average(results) : results.filter((r) => r.game === game).map((r) => ({ player_id: r.player_id, top: r.top, days: 1 }));
    // A missed day counts as 100%.
    return sum(daily).map((l) => ({ player_id: l.player_id, top: (l.sum + (days.length - l.days) * 100) / days.length, score: null, days: l.days }));
  }
  // All time: stored sums of closed days, plus all recent days that are not closed yet.
  const open = list(addDays(today, -9), addDays(today, 1));
  const done = await db.prepare(`SELECT day FROM final_days WHERE day >= ?`).bind(open[0]).all<{ day: Day }>();
  const live = open.filter((d) => !done.results.some((x) => x.day === d));
  const [stored, fresh] = await Promise.all([
    db.prepare(`SELECT t.player_id, t.days, t.sum FROM totals t JOIN players p ON p.id = t.player_id AND p.hidden = 0 WHERE t.game = ?`).bind(game).all<{ player_id: number; days: number; sum: number }>(),
    live.length ? db.prepare(TOPS(live.length)).bind(...live).all<{ player_id: number; day: Day; game: string; top: number }>() : null,
  ]);
  const results = fresh?.results ?? [];
  const daily = game === "all" ? average(results) : results.filter((r) => r.game === game).map((r) => ({ player_id: r.player_id, top: r.top, days: 1 }));
  return sum([...stored.results.map((s) => ({ player_id: s.player_id, top: s.sum, days: s.days })), ...daily])
    .filter((l) => l.days >= MIN_DAYS_ALL_TIME)
    .map((l) => ({ player_id: l.player_id, top: l.sum / l.days, score: null, days: l.days }));
}

/** Average over all games of a day. A game that is not finished counts as 100%. */
export function average(results: { player_id: number; day: Day; top: number }[]): { player_id: number; day: Day; top: number; days: number }[] {
  const byDay = new Map<string, { player_id: number; day: Day; sum: number; n: number }>();
  for (const r of results) {
    const key = `${r.player_id}/${r.day}`;
    const entry = byDay.get(key) ?? { player_id: r.player_id, day: r.day, sum: 0, n: 0 };
    entry.sum += r.top;
    entry.n++;
    byDay.set(key, entry);
  }
  return [...byDay.values()].map((d) => {
    const games = rankedOn(d.day).length;
    return { player_id: d.player_id, day: d.day, top: (d.sum + (games - d.n) * 100) / games, days: 1 };
  });
}

function sum(daily: { player_id: number; top: number; days: number }[]) {
  const players = new Map<number, { player_id: number; sum: number; days: number }>();
  for (const d of daily) {
    const entry = players.get(d.player_id) ?? { player_id: d.player_id, sum: 0, days: 0 };
    entry.sum += d.top;
    entry.days += d.days;
    players.set(d.player_id, entry);
  }
  return [...players.values()];
}

type Ranked = Line & { rank: number };
const cache = new Map<string, { until: number; rows: Ranked[] }>();
export const clearCache = () => cache.clear();

export async function board(db: D1Database, game: RankedGame | "all", range: Range, today: Day, me: number | null, now: number): Promise<Board> {
  const key = `${game}/${range}/${today}`;
  let hit = cache.get(key);
  if (!hit || hit.until < now) {
    const rows = (await lines(db, game, range, today, now)).sort((a, b) => a.top - b.top || a.player_id - b.player_id) as Ranked[];
    rows.forEach((row, i) => (row.rank = i && Math.abs(rows[i - 1].top - row.top) < 1e-9 ? rows[i - 1].rank : i + 1));
    hit = { until: now + (range === "all" ? 600_000 : 30_000), rows };
    if (cache.size > 200) cache.clear();
    cache.set(key, hit);
  }
  const { rows } = hit;
  const mine = me === null ? -1 : rows.findIndex((r) => r.player_id === me);
  const top = rows.slice(0, TOP);
  const near = mine >= TOP ? rows.slice(Math.max(TOP, mine - AROUND), mine + AROUND + 1) : [];
  const ids = [...new Set([...top, ...near].map((r) => r.player_id))];
  const names = new Map<number, string>();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT id, name FROM players WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ id: number; name: string }>();
    results.forEach((p) => names.set(p.id, p.name));
  }
  const show = (r: Ranked): BoardRow => ({ rank: r.rank, id: r.player_id, name: names.get(r.player_id) ?? "Player", top: r.top, score: r.score, days: r.days });
  return {
    rows: top.map(show),
    around: near.map(show),
    me: mine >= 0 ? show(rows[mine]) : null,
    players: rows.length,
    final: range === "today" && isFinalDay(today, now),
  };
}

/** Where one player stands in each game of a day. */
export async function standings(db: D1Database, day: Day, me: number, now: number): Promise<Record<string, Standing>> {
  const { results } = await db
    .prepare(
      `SELECT m.game, COUNT(*) AS players, SUM(r.score > m.score) AS better, SUM(r.score = m.score) AS same
       FROM results m JOIN results r ON r.day = m.day AND r.game = m.game
       JOIN players p ON p.id = r.player_id AND (p.hidden = 0 OR p.id = m.player_id)
       WHERE m.player_id = ? AND m.day = ? GROUP BY m.game`,
    )
    .bind(me, day)
    .all<{ game: string; players: number; better: number; same: number }>();
  return Object.fromEntries(
    results.map((r) => [r.game, { rank: r.better + 1, players: r.players, top: topPercent(r.better, r.same, r.players), final: isFinalDay(day, now) }]),
  );
}

/** Adds days that can no longer change to the stored sums. Runs every night. */
export async function closeDays(db: D1Database, now: number): Promise<Day[]> {
  const today = new Date(now).toISOString().slice(0, 10);
  const { results } = await db
    .prepare(`SELECT DISTINCT day FROM results WHERE day < ? AND day NOT IN (SELECT day FROM final_days) ORDER BY day`)
    .bind(addDays(today, -1))
    .all<{ day: Day }>();
  const days = results.map((r) => r.day).filter((d) => isFinalDay(d, now));
  for (const day of days) {
    const tops = await db.prepare(TOPS(1)).bind(day).all<{ player_id: number; game: string; top: number }>();
    const rows = [
      ...tops.results.map((r) => ({ player_id: r.player_id, game: r.game, top: r.top })),
      ...average(tops.results.map((r) => ({ ...r, day }))).map((r) => ({ player_id: r.player_id, game: "all", top: r.top })),
    ];
    // One transaction per day, so a day is never counted twice.
    await db.batch([
      db.prepare(`INSERT INTO final_days (day) VALUES (?)`).bind(day),
      ...rows.map((r) =>
        db.prepare(`INSERT INTO totals (player_id, game, days, sum) VALUES (?, ?, 1, ?)
          ON CONFLICT (player_id, game) DO UPDATE SET days = days + 1, sum = sum + excluded.sum`).bind(r.player_id, r.game, r.top),
      ),
    ]);
  }
  clearCache();
  return days;
}
