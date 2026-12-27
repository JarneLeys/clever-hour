import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  bestMove, canFinish, cardsHome, finishMove, hint, isRed, isWon, play, rankOf, replay, seedFor, step, suitOf, type Card, type Entry, type Game,
} from "../../../../shared/solitaire";
import { GAME_NAMES } from "../../config/app";
import { buzz } from "../../core/device";
import { getPlay, putState } from "../../core/store";
import { t } from "../../i18n/en";
import { GameBar, NextButton } from "../../ui/Game";
import { Icon } from "../../ui/Icon";
import type { GameScreenProps } from "../types";
import type { SolitaireState } from ".";
import "./solitaire.css";

const s = t.solitaire;
const FACES = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const GAP = 4;
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** Where a card lies and where it can be picked up. */
interface Spot {
  x: number;
  y: number;
  z: number;
  open: boolean;
  from: string | null;
  count: number;
}

function layout(game: Game, width: number, height: number) {
  const w = (width - 6 * GAP) / 7;
  const h = Math.round(w * 1.42);
  const col = (i: number) => i * (w + GAP);
  const top = h + 16;
  const { columns, stock, waste, home } = game.table;
  const spots: Spot[] = Array(52);
  home.forEach((n, suit) => {
    for (let r = 0; r < n; r++) spots[suit * 13 + r] = { x: col(suit), y: 0, z: r, open: true, from: r === n - 1 ? `f${suit}` : null, count: 1 };
  });
  waste.forEach((card, i) => (spots[card] = { x: col(5), y: 0, z: i, open: true, from: i === waste.length - 1 ? "w" : null, count: 1 }));
  stock.forEach((card, i) => (spots[card] = { x: col(6), y: 0, z: i, open: false, from: null, count: 1 }));
  columns.forEach(({ cards, up }, c) => {
    const hidden = Math.min(w * 0.2, 11);
    const room = height - top - h - hidden * up;
    const fan = Math.min(w * 0.6, room / Math.max(1, cards.length - up - 1));
    let y = top;
    cards.forEach((card, i) => {
      spots[card] = { x: col(c), y, z: i, open: i >= up, from: i >= up ? String(c) : null, count: cards.length - i };
      y += i < up ? hidden : fan;
    });
  });
  return { w, h, col, top, spots };
}

export function SolitaireScreen({ date }: GameScreenProps) {
  const seed = seedFor(date);
  const saved = (getPlay(date, "solitaire")?.state as SolitaireState | undefined) ?? { log: [], ms: 0, quit: false };
  const game = useMemo(() => replay(seed, saved.log), [seed, saved.log]);
  const won = isWon(game.table);
  const over = won || saved.quit;

  // Time only runs while the game is on screen.
  const since = useRef<number | null>(null);
  const [, tick] = useState(0);
  const elapsed = () => saved.ms + (since.current === null ? 0 : Date.now() - since.current);
  const latest = useRef(saved);
  latest.current = saved;
  const save = (change: Partial<SolitaireState>) => {
    const ms = elapsed();
    if (since.current !== null) since.current = Date.now();
    putState(date, "solitaire", { ...latest.current, ms, ...change });
  };

  useEffect(() => {
    if (over) return;
    const resume = () => (since.current = Date.now());
    const pause = () => {
      if (since.current === null) return;
      const ms = latest.current.ms + Date.now() - since.current;
      since.current = null;
      if (latest.current.log.length) putState(date, "solitaire", { ...latest.current, ms });
    };
    const onHide = () => (document.hidden ? pause() : resume());
    if (!document.hidden) resume();
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
      pause();
    };
  }, [over]);

  const board = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = board.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [over]);

  const [moved, setMoved] = useState<Card[]>([]);
  const [shown, setShown] = useState<{ cards: Card[]; to: string } | null>(null);
  const [note, setNote] = useState("");
  const [finishing, setFinishing] = useState(false);
  const help = useRef<HTMLDialogElement>(null);
  const [sure, setSure] = useState(false);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 2200);
    return () => clearTimeout(timer);
  }, [note]);

  const cardsOf = (move: Entry): Card[] => {
    const [from, , count] = move.split(":");
    const { columns, waste, home, stock } = game.table;
    if (move === "d") return stock.length ? [stock[stock.length - 1]] : [];
    if (from === "w") return waste.slice(-1);
    if (from[0] === "f") return [Number(from[1]) * 13 + home[Number(from[1])] - 1];
    return columns[Number(from)].cards.slice(-Number(count ?? 1));
  };

  const act = (move: Entry): boolean => {
    const next = over ? null : step(game, move);
    if (!next) return false;
    if (move !== "u") setMoved(cardsOf(move));
    setShown(null);
    setNote("");
    buzz(isWon(next.table) ? "good" : "tap");
    save({ log: [...saved.log, move] });
    return true;
  };

  useEffect(() => {
    if (!finishing || over) return setFinishing(false);
    const timer = setTimeout(() => act(finishMove(game.table)), 70);
    return () => clearTimeout(timer);
  }, [finishing, saved.log]);

  const giveHint = () => {
    const move = hint(game.table);
    if (!move) return setNote(s.noHint);
    setShown({ cards: move === "d" ? [] : cardsOf(move), to: move === "d" ? "stock" : move.split(":")[1] });
    save({ log: [...saved.log, "h"] });
  };

  const { w, h, col, top, spots } = layout(game, size.width, size.height);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const drag = useRef<{ id: number; x: number; y: number; card: Card; cards: Card[]; from: string; on: boolean } | null>(null);
  const place = (card: Card, dx = 0, dy = 0) => {
    const el = refs.current[card];
    if (el) el.style.transform = `translate(${spots[card].x + dx}px, ${spots[card].y + dy}px)`;
  };

  const onDown = (e: PointerEvent) => {
    if (drag.current || finishing || over || e.button > 0) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-card]");
    if (!el) return;
    const card = Number(el.dataset.card);
    const spot = spots[card];
    if (!spot.from) return;
    const column = /^\d$/.test(spot.from) ? game.table.columns[Number(spot.from)].cards : null;
    const cards = column ? column.slice(-spot.count) : [card];
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, card, cards: [...cards], from: spot.from, on: false };
    board.current!.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.on && Math.hypot(dx, dy) < 8) return;
    d.on = true;
    for (const card of d.cards) {
      refs.current[card]?.classList.add("drag");
      place(card, dx, dy);
    }
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const count = d.cards.length;
    const tail = count > 1 ? `:${count}` : "";
    if (!d.on) {
      if (e.type === "pointerup" && d.from[0] !== "f" && !act(bestMove(game.table, d.from, count) ?? "none")) {
        const el = refs.current[d.card];
        el?.classList.remove("no");
        void el?.offsetWidth;
        el?.classList.add("no");
      }
      return;
    }
    for (const card of d.cards) {
      refs.current[card]?.classList.remove("drag");
      place(card);
    }
    if (e.type !== "pointerup") return;
    // Of all places the card overlaps, take the closest legal one.
    const x = spots[d.card].x + e.clientX - d.x;
    const y = spots[d.card].y + e.clientY - d.y;
    const targets = [
      ...(y < h * 0.8 ? [{ move: `${d.from}:f`, off: x < col(4) ? 0 : 9e9 }] : []),
      ...game.table.columns.map((_, i) => ({ move: `${d.from}:${i}${tail}`, off: y > top - h * 0.7 ? Math.abs(col(i) - x) : 9e9 })),
    ].filter((target) => target.off < w * 0.9 && play(game.table, target.move)).sort((a, b) => a.off - b.off);
    if (targets.length) act(targets[0].move);
  };

  if (over)
    return (
      <main class="game game-solitaire sol">
        <GameBar title={GAME_NAMES.solitaire} />
        <div class="fan" aria-hidden="true">
          {[0, 1, 2, 3].map((suit) => {
            const n = game.table.home[suit];
            return <Face key={suit} card={suit * 13 + Math.max(0, n - 1)} blank={!n} />;
          })}
        </div>
        <section class="panel result">
          <h2>{won ? s.won : s.lost}</h2>
          <p>{won ? s.wonText(game.moves, clock(saved.ms), game.hints) : s.lostText(cardsHome(game.table))}</p>
          <NextButton date={date} />
        </section>
      </main>
    );

  const { stock, waste } = game.table;
  return (
    <main class="game game-solitaire sol">
      <GameBar
        title={GAME_NAMES.solitaire}
        sub={`${s.moves(game.moves)} · ${clock(elapsed())}`}
        onHelp={() => { setSure(false); help.current?.showModal(); }}
      />
      <div
        class="table"
        ref={board}
        style={{ "--w": `${w}px`, "--h": `${h}px` }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {size.width > 0 && (
          <>
            {[0, 1, 2, 3].map((suit) => (
              <div key={`f${suit}`} class={`spot ${shown?.to === "f" && shown.cards.some((card) => suitOf(card) === suit) ? "aim" : ""}`} style={{ transform: `translate(${col(suit)}px, 0)` }}><Suit suit={suit} /></div>
            ))}
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <div key={`c${i}`} class={`spot ${shown?.to === String(i) ? "aim" : ""}`} style={{ transform: `translate(${col(i)}px, ${top}px)` }} />
            ))}
            {spots.map((spot, card) => (
              <div
                key={card}
                ref={(el) => void (refs.current[card] = el)}
                data-card={card}
                class={`card ${spot.open ? "" : "back"} ${shown?.cards.includes(card) || (shown && shown.to === String(spot.from) && spot.count === 1) ? "glow" : ""}`}
                style={{ transform: `translate(${spot.x}px, ${spot.y}px)`, zIndex: spot.z + (moved.includes(card) ? 60 : 0) }}
                {...(spot.open && spot.from
                  ? {
                      role: "button",
                      tabIndex: 0,
                      "aria-label": s.card(s.ranks[rankOf(card)], s.suits[suitOf(card)]),
                      onKeyDown: (e: KeyboardEvent) => e.key === "Enter" && spot.from![0] !== "f" && act(bestMove(game.table, spot.from!, spot.count) ?? "none"),
                    }
                  : { "aria-hidden": true })}
              >
                {spot.open && <CardFace card={card} />}
              </div>
            ))}
            <button
              class={`stock ${stock.length ? "" : "turn"} ${shown?.to === "stock" ? "aim" : ""}`}
              style={{ transform: `translate(${col(6)}px, 0)` }}
              aria-label={stock.length ? s.stock : s.recycle}
              disabled={(!stock.length && !waste.length) || finishing}
              onClick={() => act("d")}
            >
              {stock.length ? stock.length : waste.length ? "↻" : ""}
            </button>
          </>
        )}
        {note && <p class="note" role="alert">{note}</p>}
      </div>
      <div class="tools">
        <button disabled={!game.past.length || finishing} onClick={() => act("u")}><Icon name="undo" />{s.undo}</button>
        <button disabled={finishing} onClick={giveHint}><Icon name="hint" />{s.hint}</button>
        <button class={canFinish(game.table) ? "ready" : ""} disabled={!canFinish(game.table) || finishing} onClick={() => setFinishing(true)}><Icon name="finish" />{s.finish}</button>
      </div>

      <dialog ref={help} class="sheet" aria-labelledby="sol-help">
        <h2 id="sol-help">{s.help.title}</h2>
        {s.help.text.map((line) => <p key={line}>{line}</p>)}
        <button class="big" onClick={() => help.current?.close()}>{t.close}</button>
        <button class="quiet" onClick={() => (sure ? save({ quit: true }) : setSure(true))}>{sure ? s.help.sure : s.help.quit}</button>
      </dialog>
    </main>
  );
}

const SUITS = [
  "M12 2.500a4.300 4.300 0 0 0-3.800 6.300A4.300 4.300 0 1 0 10.700 16L9 21.500h6L13.300 16a4.300 4.300 0 1 0 2.500-7.200A4.300 4.300 0 0 0 12 2.500Z",
  "M12 2l7.500 10L12 22 4.500 12Z",
  "M12 21C6 15.500 3 12.500 3 8.500A4.700 4.700 0 0 1 12 6.500a4.700 4.700 0 0 1 9 2c0 4-3 7-9 12.500Z",
  "M12 2c5 6 9 8 9 12a4.500 4.500 0 0 1-7.500 3.300L15 22H9l1.500-4.700A4.500 4.500 0 0 1 3 14c0-4 4-6 9-12Z",
];
const Suit = ({ suit }: { suit: number }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={SUITS[suit]} /></svg>;

const CardFace = ({ card }: { card: Card }) => (
  <span class={`face ${isRed(card) ? "red" : ""}`}>
    <b>{FACES[rankOf(card)]}</b><Suit suit={suitOf(card)} /><Suit suit={suitOf(card)} />
  </span>
);
const Face = ({ card, blank }: { card: Card; blank: boolean }) => <div class={blank ? "spot" : "card"}>{blank ? <Suit suit={suitOf(card)} /> : <CardFace card={card} />}</div>;
