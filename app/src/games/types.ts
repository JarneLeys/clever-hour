import type { ComponentType } from "preact";
import type { Day } from "../../../shared/days";
import type { GameId } from "../config/app";

export interface GameScreenProps {
  date: Day;
}

/** Everything the app needs to know about a game. Games never import each other. */
export interface GameModule<Puzzle = unknown, State = unknown> {
  id: GameId;
  /** First day this game is part of the daily set. */
  activeFrom: Day;
  /** Is there a puzzle for this day? */
  has(date: Day): boolean;
  load(date: Day): Puzzle;
  status(puzzle: Puzzle, state: State): "playing" | "done";
  /** Comparable result for one day. Higher is always better. */
  score(puzzle: Puzzle, state: State): number;
  /** What the server needs to check the result itself. */
  proof(state: State): unknown;
  /** A score on the leaderboard, in words. */
  scoreLabel(score: number): string;
  /** How far the player is, from 0 to 1. Fills the dial. */
  progress(puzzle: Puzzle, state: State): number;
  /** One short line for the dial. */
  summary(puzzle: Puzzle, state: State): string;
  Screen: ComponentType<GameScreenProps>;
}
