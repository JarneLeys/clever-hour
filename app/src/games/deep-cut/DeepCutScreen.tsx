import { flushSync } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { judge, POINTS, promptsFor, rarer, SECONDS, totalPoints } from "../../../../shared/deep-cut";
import { GAME_NAMES } from "../../config/app";
import { buzz } from "../../core/device";
import { getPlay, putState } from "../../core/store";
import { t } from "../../i18n/en";
import { GameBar, NextButton } from "../../ui/Game";
import type { GameScreenProps } from "../types";
import type { DeepCutState } from ".";
import "./deep-cut.css";

const c = t.deepCut;

export function DeepCutScreen({ date }: GameScreenProps) {
  const prompts = promptsFor(date);
  const { answers, deadline } = (getPlay(date, "deep-cut")?.state as DeepCutState | undefined) ?? { answers: [], deadline: null };
  // Coming back to a finished game goes straight to the score.
  const [finished, setFinished] = useState(answers.length === prompts.length);
  const [now, setNow] = useState(Date.now());
  const input = useRef<HTMLInputElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  const save = (state: DeepCutState) => putState(date, "deep-cut", state);

  const ask = () => {
    // The keyboard only opens on iPhone when the field gets focus during the tap itself.
    flushSync(() => {
      setNow(Date.now());
      save({ answers, deadline: Date.now() + SECONDS * 1000 });
    });
    input.current?.focus();
  };

  const answer = (text: string) => {
    if (deadline === null) return;
    const verdict = judge(prompts[answers.length], text);
    buzz(verdict ? "good" : "bad");
    save({ answers: [...answers, text.trim()], deadline: null });
  };

  useEffect(() => {
    if (deadline === null) return;
    const tick = () => (Date.now() >= deadline ? answer("") : setNow(Date.now()));
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [deadline]);

  useEffect(() => {
    if (deadline === null) next.current?.focus({ preventScroll: true });
  }, [deadline]);

  if (finished) return <Score date={date} answers={answers} />;

  const asking = deadline !== null;
  const left = asking ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
  const index = asking ? answers.length : answers.length - 1;
  const prompt = prompts[index];

  if (!prompt)
    return (
      <main class="game game-deep-cut cut">
        <GameBar title={GAME_NAMES["deep-cut"]} />
        <div class="intro">
          <h2>{c.title}</h2>
          <Tiers />
          <ul>{c.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
          <p>{c.honest}</p>
        </div>
        <section class="panel">
          <p class="small">{c.clock}</p>
          <button class="big" onClick={ask}>{c.start}</button>
        </section>
      </main>
    );

  const given = answers[index];
  const verdict = asking ? null : judge(prompt, given);

  return (
    <main class="game game-deep-cut cut">
      <GameBar title={GAME_NAMES["deep-cut"]} sub={c.question(index + 1, prompts.length)} />
      <ol class="steps" aria-hidden="true">
        {prompts.map((p, i) => {
          const tier = i < answers.length ? (judge(p, answers[i])?.tier ?? 0) : null;
          return <li key={p.q} class={tier === null ? (i === index ? "now" : "") : "done"} style={{ "--h": `${((tier ?? 0) / 6) * 100}%` }} />;
        })}
      </ol>
      <h2 class="prompt" aria-live="polite">{prompt.q}</h2>

      {asking ? (
        <form
          class="ask"
          onSubmit={(e) => {
            e.preventDefault();
            const text = input.current!.value;
            if (text.trim()) answer(text);
          }}
        >
          <div class={`clock ${left <= 5 ? "low" : ""}`}>
            <span class="track"><span style={{ transform: `scaleX(${Math.max(0, (deadline - now) / 1000 / SECONDS)})` }} /></span>
            <strong role="timer" aria-label={c.seconds(left)}>{left}</strong>
          </div>
          <input
            ref={input}
            key={index}
            aria-label={c.label}
            placeholder={c.label}
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck={false}
            enterkeyhint="done"
            maxLength={60}
          />
          <button class="big">{c.submit}</button>
        </form>
      ) : (
        <div class="verdict" role="status">
          {verdict ? (
            <>
              <strong class="big-points">{verdict.points}</strong>
              <p class="tier">{c.tiers[verdict.tier - 1]}</p>
              <p>{verdict.name}</p>
            </>
          ) : (
            <>
              <strong class="big-points">0</strong>
              <p class="tier">{given ? c.wrong : c.late}</p>
              {given && <p>{c.said(given)}</p>}
            </>
          )}
          <p class="rarer"><b>{c.rarer}</b> {rarer(prompt, verdict?.name).join(", ")}</p>
          <button ref={next} class="big" onClick={() => (answers.length === prompts.length ? setFinished(true) : ask())}>
            {answers.length === prompts.length ? c.results : c.nextQuestion}
          </button>
        </div>
      )}
    </main>
  );
}

const Tiers = () => (
  <ol class="tiers">
    {c.tiers.map((name, i) => (
      <li key={name} style={{ width: `${100 - i * 9}%` }}><span>{name}</span><b>{POINTS[i]}</b></li>
    ))}
  </ol>
);

function Score({ date, answers }: { date: string; answers: string[] }) {
  const prompts = promptsFor(date);
  return (
    <main class="game game-deep-cut cut">
      <GameBar title={GAME_NAMES["deep-cut"]} />
      <div class="total"><strong>{totalPoints(prompts, answers)}</strong><span>{c.outOf(prompts.length * 100)}</span></div>
      <section class="panel list">
        <ul>
          {prompts.map((prompt, i) => {
            const verdict = judge(prompt, answers[i]);
            return (
              <li key={prompt.q}>
                <div>
                  <p class="q">{prompt.q}</p>
                  <p class="a">{verdict ? verdict.name : answers[i] ? <s>{answers[i]}</s> : c.late}</p>
                  <p class="r">{c.rarer} {rarer(prompt, verdict?.name).join(", ")}</p>
                </div>
                <div class="mark">
                  <b class={`t${verdict?.tier ?? 0}`}>{verdict?.points ?? 0}</b>
                  {verdict && <span>{c.tiers[verdict.tier - 1]}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <NextButton date={date} />
      </section>
    </main>
  );
}
