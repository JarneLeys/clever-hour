import type { ComponentChildren } from "preact";
import type { Day } from "../../../shared/days";
import { GAME_NAMES } from "../config/app";
import { back, goNext, nextGame, store } from "../core/store";
import { t } from "../i18n/en";
import { Icon } from "./Icon";

interface BarProps {
  title: string;
  sub?: ComponentChildren;
  onHelp?: () => void;
}

export const GameBar = ({ title, sub, onHelp }: BarProps) => (
  <header class="bar">
    <button class="round" aria-label={t.back} onClick={back}><Icon name="back" /></button>
    <div>
      <h1>{title}</h1>
      {sub != null && <p>{sub}</p>}
    </div>
    {onHelp ? <button class="round" aria-label={t.help} onClick={onHelp}>?</button> : <span class="round" style="visibility: hidden" />}
  </header>
);

/** After a game: the next one of today, or back to the dial. */
export function NextButton({ date }: { date: Day }) {
  const next = date === store.today ? nextGame() : undefined;
  if (!next) return <button class="big" onClick={back}>{t.toToday}</button>;
  return (
    <>
      <button class={`big game-${next.id}`} onClick={() => goNext({ name: "game", gameId: next.id, date })}>
        {t.next(GAME_NAMES[next.id])}
      </button>
      <button class="quiet" onClick={back}>{t.toToday}</button>
    </>
  );
}
