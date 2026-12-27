import { useEffect, useRef, useState } from "preact/hooks";
import type { Board, BoardRow, Range } from "../../../shared/ranking";
import { GAME_NAMES, type GameId } from "../config/app";
import { loadBoard, messageOf, report, type ApiError } from "../core/ranking";
import { go, store } from "../core/store";
import { dial, gameById } from "../games/registry";
import { t } from "../i18n/en";
import { Icon } from "../ui/Icon";

const r = t.ranking;
const RANGES: Range[] = ["today", "week", "all"];
const BOARDS: ("all" | GameId)[] = ["all", ...dial];
const nameOf = (game: GameId | "all") => (game === "all" ? r.all : GAME_NAMES[game]);

export function Ranking() {
  const { ranking, api } = store;
  const [game, setGame] = useState<GameId | "all">("all");
  const [range, setRange] = useState<Range>("today");
  const [board, setBoard] = useState<Board | null>(null);
  const [problem, setProblem] = useState("");
  const [round, setRound] = useState(0);
  const help = useRef<HTMLDialogElement>(null);
  const id = ranking.status === "on" ? ranking.id : null;

  useEffect(() => {
    if (!api) return;
    let current = true;
    setBoard(null);
    setProblem("");
    loadBoard(game, range).then(
      (b) => current && setBoard(b),
      (error) => current && setProblem((error as ApiError).code === "offline" ? r.offline : messageOf(error)),
    );
    return () => void (current = false);
  }, [api, game, range, round, id]);

  const best = board?.rows[0]?.points ?? 0;
  const row = (line: BoardRow) => <Row key={`${game}/${range}/${line.id}`} row={line} game={game} range={range} best={best} mine={line.id === id} />;

  return (
    <main class="page ranking">
      <header>
        <h1>{r.title}</h1>
        {api && (
          <button class={`me-pill ${ranking.status === "on" ? "" : "join"}`} onClick={() => go({ name: "account" })}>
            {ranking.status === "on" ? <><span class="face-letter" aria-hidden="true">{[...ranking.name][0].toUpperCase()}</span><span class="cut-off">{ranking.name}</span></> : r.join}
          </button>
        )}
      </header>
      {!api ? <p class="empty">{r.noServer}</p> : (
        <>
          <div class="ranges" role="radiogroup" aria-label={r.period}>
            {RANGES.map((value) => (
              <label key={value}><input type="radio" name="range" checked={range === value} onChange={() => setRange(value)} /><span>{r.ranges[value]}</span></label>
            ))}
          </div>
          <div class="chips" role="radiogroup" aria-label={r.game}>
            {BOARDS.map((value) => (
              <label key={value} class={`${value === "all" ? "" : `game-${value}`} ${game === value ? "wide" : ""}`}>
                <input type="radio" name="game" checked={game === value} onChange={() => setGame(value)} aria-label={nameOf(value)} />
                <span><Icon name={value === "all" ? "star" : value} size={22} />{game === value && <b>{nameOf(value)}</b>}</span>
              </label>
            ))}
          </div>

          {problem ? (
            <div class="empty"><p>{problem}</p><button class="quiet" onClick={() => setRound(round + 1)}>{r.retry}</button></div>
          ) : !board ? (
            <p class="empty" aria-busy="true">{t.loading}</p>
          ) : !board.players ? (
            <p class="empty">{r.empty[range]}</p>
          ) : (
            <ol class="board-list">
              {board.rows.map(row)}
              {board.around.length > 0 && <li class="gap" aria-hidden="true">···</li>}
              {board.around.map(row)}
            </ol>
          )}
          <button class="quiet" onClick={() => help.current?.showModal()}>{r.how}</button>
          <dialog ref={help} class="sheet" aria-labelledby="how">
            <h2 id="how" tabIndex={-1} autofocus>{r.how}</h2>
            <dl>{dial.map((id) => <div key={id} class={`game-${id}`}><dt><Icon name={id} size={22} />{GAME_NAMES[id]}</dt><dd>{r.rules[id]}</dd></div>)}</dl>
            {r.howText.map((line) => <p key={line}>{line}</p>)}
            <button class="big" onClick={() => help.current?.close()}>{t.close}</button>
          </dialog>
        </>
      )}
    </main>
  );
}

function Row({ row, game, range, best, mine }: { row: BoardRow; game: GameId | "all"; range: Range; best: number; mine: boolean }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const canReport = store.ranking.status === "on" && !mine;
  const detail = row.score !== null && game !== "all" ? gameById(game).scoreLabel(row.score) : null;
  return (
    <li class={mine ? "mine" : ""}>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class={`place p${row.rank}`}>{row.rank}</span>
        <span class="who">
          <span class="cut-off">{row.name}</span>
          {game === "all"
            ? <span class="bar-line" aria-hidden="true">{dial.filter((id) => row.parts[id]).map((id) => <i key={id} class={`game-${id}`} style={{ width: `${best ? ((row.parts[id] ?? 0) / best) * 100 : 0}%` }} />)}</span>
            : detail && game !== "on-this-day" && <small>{detail}</small>}
        </span>
        <strong>{row.points}<small> {r.pts}</small></strong>
      </button>
      {open && (game === "all" || canReport) && (
        <div class="more">
          {game === "all" && (
            <ul>{dial.map((id) => <li key={id} class={`game-${id}`}><Icon name={id} size={20} /><span>{GAME_NAMES[id]}</span><b>{row.parts[id] ?? (range === "today" ? r.notYet : 0)}</b></li>)}</ul>
          )}
          {canReport && <button class="flag" disabled={done} onClick={() => report(row.id).then(() => setDone(true), () => {})}>{done ? r.reported : r.report}</button>}
        </div>
      )}
    </li>
  );
}
