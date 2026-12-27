import { addDays, type Day } from "./days";

export type Range = "today" | "week" | "all";
export const MIN_PLAYERS_FOR_PERCENT = 20;
export const MIN_DAYS_ALL_TIME = 7;
/** A day is final 48 hours after it ends in UTC. */
export const FINAL_AFTER_HOURS = 48;

/** Lower is better. Players with the same score share the middle of their group. */
export const topPercent = (better: number, same: number, players: number): number => ((better + same / 2) / players) * 100;
/** Rounded up, never below 1. */
export const shownPercent = (top: number): number => Math.max(1, Math.ceil(top - 1e-9));

export interface Standing {
  /** Players with a better score, plus one. */
  rank: number;
  players: number;
  top: number;
  final: boolean;
}
export interface BoardRow {
  rank: number;
  id: number;
  name: string;
  /** Average top %, unrounded. */
  top: number;
  /** Score of the day, only for one game and today. */
  score: number | null;
  days: number;
}
export interface Board {
  rows: BoardRow[];
  /** Me and the players around me, if I am not in the top. */
  around: BoardRow[];
  me: BoardRow | null;
  players: number;
  final: boolean;
}

/** Monday of the week of this day. */
export const weekStart = (day: Day): Day => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/** Is it, or was it just, this day somewhere in the world? */
export function isActiveDay(day: Day, now: number): boolean {
  const start = Date.parse(`${day}T00:00:00Z`);
  return now >= start - 14 * 3_600_000 && now < start + (24 + FINAL_AFTER_HOURS) * 3_600_000;
}
export const isFinalDay = (day: Day, now: number): boolean => now >= Date.parse(`${day}T00:00:00Z`) + (24 + FINAL_AFTER_HOURS) * 3_600_000;

export const NAME_MIN = 2;
export const NAME_MAX = 16;
export const cleanName = (name: string): string => name.normalize("NFC").replace(/\s+/g, " ").trim();
export const nameFits = (name: string): boolean => name.length >= NAME_MIN && name.length <= NAME_MAX && /^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(name);
