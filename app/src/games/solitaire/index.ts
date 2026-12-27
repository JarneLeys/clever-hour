import { FIRST_DAY } from "../../../../shared/days";
import { cardsHome, isWon, replay, seedFor, solitaireScore, type Entry } from "../../../../shared/solitaire";
import { t } from "../../i18n/en";
import type { GameModule } from "../types";
import { SolitaireScreen } from "./SolitaireScreen";

export interface SolitaireState {
  /** Everything the player did, so the game can be rebuilt and checked. */
  log: Entry[];
  ms: number;
  quit: boolean;
}

export const solitaire: GameModule<number, SolitaireState> = {
  id: "solitaire",
  activeFrom: FIRST_DAY,
  has: () => true,
  load: seedFor,
  status: (seed, { log, quit }) => (quit || isWon(replay(seed, log).table) ? "done" : "playing"),
  score: (seed, { log, ms }) => solitaireScore(replay(seed, log), ms),
  progress: (seed, { log }) => cardsHome(replay(seed, log).table) / 52,
  summary: (seed, { log, quit }) => {
    const { table, moves } = replay(seed, log);
    return isWon(table) ? t.solitaire.solvedShort(moves) : quit ? t.solitaire.quitShort : t.solitaire.home(cardsHome(table));
  },
  Screen: SolitaireScreen,
};
