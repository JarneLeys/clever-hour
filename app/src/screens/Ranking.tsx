import { useEffect, useState } from "preact/hooks";
import { NAME_MAX, shownPercent, type Board, type BoardRow, type Range } from "../../../shared/ranking";
import { GAME_NAMES, SITE_URL, type GameId } from "../config/app";
import { ApiError, joinRanking, leaveRanking, loadBoard, rename, report } from "../core/ranking";
import { setRanking, store } from "../core/store";
import { dial, gameById } from "../games/registry";
import { t } from "../i18n/en";
import { Icon } from "../ui/Icon";

const r = t.ranking;
const messageOf = (error: unknown) => r.errors[(error as ApiError).code] ?? r.errors.server;
const RANGES: Range[] = ["today", "week", "all"];

export function Ranking() {
  const { ranking, api } = store;
  return (
    <main class="page ranking">
      <h1>{r.title}</h1>
      {!api ? <p class="empty">{r.noServer}</p> : ranking.status === "ask" ? <Join /> : <Boards />}
    </main>
  );
}

function NameForm({ start = "", button, onSave }: { start?: string; button: string; onSave: (name: string) => Promise<void> }) {
  const [name, setName] = useState(start);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setProblem("");
        try {
          await onSave(name);
        } catch (error) {
          setProblem(messageOf(error));
        }
        setBusy(false);
      }}
    >
      <label for="nickname">{r.name}</label>
      <input id="nickname" class="name" type="text" value={name} maxLength={NAME_MAX} autocomplete="off" spellcheck={false} onInput={(e) => setName(e.currentTarget.value)} />
      {problem && <p class="problem" role="alert">{problem}</p>}
      <button class="big" disabled={busy}>{button}</button>
    </form>
  );
}

const Join = () => (
  <>
    <h2>{r.joinTitle}</h2>
    <p>{r.joinText}</p>
    <NameForm button={r.join} onSave={joinRanking} />
    <p class="small">{r.stored} <a href={`${SITE_URL}privacy.html`} target="_blank" rel="noopener">{r.privacy}</a></p>
    <button class="quiet" onClick={() => setRanking({ status: "off" })}>{r.later}</button>
  </>
);

function Boards() {
  const { ranking } = store;
  const [game, setGame] = useState<GameId | "all">("all");
  const [range, setRange] = useState<Range>("today");
  const [board, setBoard] = useState<Board | null>(null);
  const [problem, setProblem] = useState("");
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    setBoard(null);
    setProblem("");
    loadBoard(game, range).then(
      (b) => current && setBoard(b),
      (error) => current && setProblem((error as ApiError).code === "offline" ? r.offline : messageOf(error)),
    );
    return () => void (current = false);
  }, [game, range, round, ranking.status]);

  const value = (row: BoardRow) => (row.score !== null && game !== "all" ? gameById(game).scoreLabel(row.score) : r.top(shownPercent(row.top)));

  return (
    <>
      <div class="choice games" role="radiogroup" aria-label={r.title}>
        <label><input type="radio" name="game" checked={game === "all"} onChange={() => setGame("all")} aria-label={r.all} /><span><Icon name="star" /></span></label>
        {dial.map((id) => (
          <label key={id} class={`game-${id}`}>
            <input type="radio" name="game" checked={game === id} onChange={() => setGame(id)} aria-label={GAME_NAMES[id]} />
            <span><Icon name={id} /></span>
          </label>
        ))}
      </div>
      <h2>{game === "all" ? r.all : GAME_NAMES[game]}</h2>
      <div class="choice">
        {RANGES.map((value) => (
          <label key={value}>
            <input type="radio" name="range" checked={range === value} onChange={() => setRange(value)} />
            <span>{r.ranges[value]}</span>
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
        <>
          <p class="sub">
            <span>{r.players(board.players)}{range === "today" && !board.final ? `, ${r.soFar}` : ""}</span>
            <span>{(game === "all" || range !== "today") && r.average}</span>
          </p>
          <ol>
            {board.rows.map((row) => <Row key={row.id} row={row} value={value(row)} />)}
            {board.around.length > 0 && <li class="gap" aria-hidden="true" />}
            {board.around.map((row) => <Row key={row.id} row={row} value={value(row)} />)}
          </ol>
        </>
      )}

      <details>
        <summary>{r.how}</summary>
        {r.howText.map((line) => <p key={line}>{line}</p>)}
      </details>
      {ranking.status === "on" ? <Me name={ranking.name} /> : (
        <><p>{r.declined}</p><button class="big" onClick={() => setRanking({ status: "ask" })}>{r.join}</button></>
      )}
    </>
  );
}

function Row({ row, value }: { row: BoardRow; value: string }) {
  const { ranking } = store;
  const mine = ranking.status === "on" && ranking.id === row.id;
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const cells = <><b>{row.rank}</b><span class="who">{row.name}{mine ? ` (${r.you})` : ""}</span><span class="what">{value}</span></>;
  if (mine) return <li class="me"><div>{cells}</div></li>;
  if (ranking.status !== "on") return <li><button disabled>{cells}</button></li>;
  return (
    <li>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>{cells}</button>
      {open && <button class="flag" disabled={done} onClick={() => report(row.id).then(() => setDone(true), () => {})}>{done ? r.reported : r.report}</button>}
    </li>
  );
}

function Me({ name }: { name: string }) {
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState("");
  return (
    <>
      {editing ? (
        <NameForm start={name} button={r.save} onSave={async (next) => { await rename(next); setEditing(false); }} />
      ) : (
        <button class="line-item" onClick={() => setEditing(true)}>{r.rename}<span>{name}</span></button>
      )}
      {problem && <p class="problem" role="alert">{problem}</p>}
      <button class="quiet" onClick={() => (sure ? leaveRanking().catch((e) => setProblem(messageOf(e))) : setSure(true))}>{sure ? r.leaveSure : r.leave}</button>
    </>
  );
}
