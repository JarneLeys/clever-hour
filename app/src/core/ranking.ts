import { isActiveDay, type Board, type Range, type Standing } from "../../../shared/ranking";
import { localDay, type Day } from "../../../shared/days";
import type { GameId } from "../config/app";
import { gameById } from "../games/registry";
import { allPlays, getPlay, onFinished, setRanking, store, storePlay } from "./store";

export class ApiError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!store.api) throw new ApiError("no-server", 0);
  const me = store.ranking;
  let answer: Response;
  try {
    answer = await fetch(`${store.api}/v1${path}`, {
      method,
      headers: me.status === "on" ? { authorization: `Bearer ${me.id}.${me.secret}` } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout?.(15_000),
    });
  } catch {
    throw new ApiError("offline", 0);
  }
  const data = await answer.json().catch(() => ({ error: "server" }));
  if (answer.ok) return data as T;
  // The player was deleted elsewhere: ask again instead of failing forever.
  if (answer.status === 401 && me.status === "on") setRanking({ status: "ask" });
  throw new ApiError(data.error ?? "server", answer.status);
}

export async function joinRanking(name: string) {
  const player = await call<{ id: number; secret: string; name: string }>("POST", "/players", { name });
  setRanking({ status: "on", ...player });
  await sync();
}

export async function rename(name: string) {
  const answer = await call<{ name: string }>("PATCH", "/me", { name });
  if (store.ranking.status === "on") setRanking({ ...store.ranking, name: answer.name });
}

export async function leaveRanking() {
  await call("DELETE", "/me");
  for (const play of allPlays()) if (play.sent || play.standing) storePlay({ ...play, sent: undefined, standing: undefined });
  setRanking({ status: "off" });
}

export const report = (id: number) => call("POST", "/reports", { id });
export const loadBoard = (game: GameId | "all", range: Range) =>
  call<Board>("GET", `/board?game=${game}&range=${range}&day=${localDay(new Date())}`);

function keep(day: Day, standings: Record<string, Standing>) {
  for (const [id, standing] of Object.entries(standings)) {
    const play = getPlay(day, id as GameId);
    if (play) storePlay({ ...play, standing });
  }
}

let busy = false;
/** Sends everything that is still waiting on this device. */
export async function sync() {
  if (busy || !store.api || store.ranking.status !== "on") return;
  busy = true;
  try {
    const waiting = allPlays().filter((p) => p.status === "done" && p.mode === "daily" && !p.sent && isActiveDay(p.date, Date.now()));
    for (const play of waiting) {
      try {
        const { standings } = await call<{ standings: Record<string, Standing> }>("POST", "/results", {
          day: play.date,
          game: play.gameId,
          proof: gameById(play.gameId).proof(play.state),
        });
        storePlay({ ...getPlay(play.date, play.gameId)!, sent: true });
        keep(play.date, standings);
      } catch (error) {
        // Refused for good: do not try again. Otherwise the result waits for a better moment.
        const { status } = error as ApiError;
        if (status === 409 || status === 422 || status === 400) storePlay({ ...play, sent: true });
        else break;
      }
    }
  } finally {
    busy = false;
  }
}

/** Fresh places for a day, because other players keep playing. */
export async function refresh(day: Day) {
  if (!store.api || store.ranking.status !== "on" || !allPlays().some((p) => p.date === day && p.sent)) return;
  try {
    keep(day, (await call<{ standings: Record<string, Standing> }>("GET", `/standings?day=${day}`)).standings);
  } catch { /* keep the last known places */ }
}

export function watchRanking() {
  onFinished(() => void sync());
  addEventListener("online", () => void sync());
  document.addEventListener("visibilitychange", () => document.hidden || void sync());
  void sync();
}
