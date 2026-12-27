import { useEffect, useState } from "preact/hooks";
import { NAME_MAX } from "../../../shared/ranking";
import { SITE_URL } from "../config/app";
import { deleteAccount, finishGoogle, hasGoogle, join, loadOptions, makeCode, pending, refreshAccount, rename, signOut, startGoogle, useCode } from "../core/account";
import { messageOf } from "../core/ranking";
import { back, setRanking, store } from "../core/store";
import { t } from "../i18n/en";
import { Icon } from "../ui/Icon";

const a = t.account;

export function Account() {
  const { ranking, api } = store;
  useEffect(() => void (loadOptions(), refreshAccount()), []);
  return (
    <main class="page account">
      <button class="round" aria-label={t.back} onClick={back}><Icon name="back" /></button>
      {!api ? <><h1>{a.title}</h1><p>{t.ranking.noServer}</p></>
        : pending.busy ? <p class="wait" role="status">{a.busy}</p>
        : pending.needsName ? <><h1>{a.pickTitle}</h1><p>{a.pickText}</p><OneField label={a.name} button={a.join} max={NAME_MAX} onSave={(name) => finishGoogle(name)} /><Stored /></>
        : ranking.status === "on" ? <Player name={ranking.name} logins={ranking.logins ?? []} code={ranking.code} />
        : <Welcome />}
    </main>
  );
}

/** One text field with a button, and the answer of the server when it says no. */
function OneField({ label, start = "", button, max, onSave }: { label: string; start?: string; button: string; max: number; onSave: (value: string) => Promise<unknown> }) {
  const [value, setValue] = useState(start);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !value.trim()) return;
        setBusy(true);
        setProblem("");
        try {
          await onSave(value);
        } catch (error) {
          setProblem(messageOf(error));
        }
        setBusy(false);
      }}
    >
      <label>
        {label}
        <input type="text" value={value} maxLength={max} autocomplete="off" autocapitalize="off" spellcheck={false} onInput={(e) => setValue(e.currentTarget.value)} />
      </label>
      {problem && <p class="problem" role="alert">{problem}</p>}
      <button class="big" disabled={busy}>{busy ? a.wait : button}</button>
    </form>
  );
}

export const GoogleButton = ({ text }: { text: string }) => (
  <button class="google" onClick={() => void startGoogle()}>
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.500c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z" />
      <path fill="#4285F4" d="M46.980 24.550c0-1.570-.15-3.090-.38-4.550H24v9.020h12.940c-.58 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z" />
      <path fill="#FBBC05" d="M10.530 28.590A14.500 14.500 0 0 1 9.770 24c0-1.600.27-3.140.76-4.590l-7.980-6.190A23.900 23.900 0 0 0 0 24c0 3.880.92 7.540 2.560 10.780l7.970-6.190z" />
      <path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z" />
    </svg>
    {text}
  </button>
);

const Stored = () => <p class="small">{a.stored} <a href={`${SITE_URL}privacy.html`} target="_blank" rel="noopener">{a.privacy}</a></p>;

function Welcome() {
  const [coded, setCoded] = useState(false);
  return (
    <>
      <h1>{a.joinTitle}</h1>
      <p>{a.joinText}</p>
      {pending.problem && <p class="problem" role="alert">{messageOf({ code: pending.problem })}</p>}
      {hasGoogle() && <><GoogleButton text={a.google} /><p class="or"><span>{a.or}</span></p></>}
      {coded
        ? <OneField label={a.codeLabel} button={a.signIn} max={24} onSave={useCode} />
        : <OneField label={a.name} button={a.join} max={NAME_MAX} onSave={join} />}
      <button class="quiet" onClick={() => setCoded(!coded)}>{coded ? a.newHere : a.haveCode}</button>
      <Stored />
      {store.ranking.status === "ask" && <button class="quiet" onClick={() => { setRanking({ status: "off" }); back(); }}>{a.later}</button>}
    </>
  );
}

function Player({ name, logins, code }: { name: string; logins: string[]; code?: string }) {
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState<"out" | "delete" | null>(null);
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
  const safe = logins.length > 0;
  const run = (action: () => Promise<unknown>) => {
    setProblem("");
    action().catch((error) => setProblem(messageOf(error)));
  };
  return (
    <>
      <div class="who-am-i"><span class="face-letter" aria-hidden="true">{[...name][0].toUpperCase()}</span><h1>{name}</h1></div>
      {pending.welcome && <p class="good" role="status">{a.welcome}</p>}
      {pending.problem && <p class="problem" role="alert">{messageOf({ code: pending.problem })}</p>}
      {editing
        ? <OneField label={a.name} start={name} button={a.save} max={NAME_MAX} onSave={async (next) => { await rename(next); setEditing(false); }} />
        : <button class="line-item" onClick={() => setEditing(true)}>{a.rename}</button>}

      <h2>{a.keepTitle}</h2>
      <p>{safe ? a.keepSafe : a.keepText}</p>
      {logins.includes("google") ? <p class="line-item">{a.googleOn}<span class="tick">✓</span></p> : hasGoogle() && <GoogleButton text={a.googleLink} />}
      {code
        ? (
          <div class="code">
            <p>{a.codeText}</p>
            <strong>{code}</strong>
            <button class="big" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true), () => {})}>{copied ? a.copied : a.copy}</button>
          </div>
        )
        : <button class="line-item" onClick={() => run(makeCode)}>{logins.includes("code") ? a.newCode : a.makeCode}</button>}
      {logins.includes("code") && !code && <p class="small">{a.codeElsewhere}</p>}

      {problem && <p class="problem" role="alert">{problem}</p>}
      <div class="ends">
        <button class="quiet" onClick={() => (sure === "out" ? run(signOut) : setSure("out"))}>{sure === "out" ? (safe ? a.outSure : a.outLost) : a.out}</button>
        <button class="quiet" onClick={() => (sure === "delete" ? run(deleteAccount) : setSure("delete"))}>{sure === "delete" ? a.deleteSure : a.delete}</button>
      </div>
    </>
  );
}
