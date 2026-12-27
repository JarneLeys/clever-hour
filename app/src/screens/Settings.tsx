import { canVibrate } from "../core/device";
import { phoneIsCalm } from "../core/motion";
import { back, go, setSettings, store } from "../core/store";
import type { Settings as SettingsData } from "../core/db";
import { t } from "../i18n/en";
import { Icon } from "../ui/Icon";

declare const __VERSION__: string;
const motions: SettingsData["motion"][] = ["system", "on", "off"];
const themes: SettingsData["theme"][] = ["system", "light", "dark"];

export function Settings() {
  const { theme, vibration, motion } = store.settings;
  return (
    <main class="page">
      <h1>{t.settings.title}</h1>
      <fieldset>
        <legend>{t.settings.theme}</legend>
        <div class="choice">
          {themes.map((value) => (
            <label key={value}>
              <input type="radio" name="theme" checked={theme === value} onChange={() => setSettings({ theme: value })} />
              <span>{t.settings.themes[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t.settings.motion}</legend>
        <div class="choice">
          {motions.map((value) => (
            <label key={value}>
              <input type="radio" name="motion" checked={motion === value} onChange={() => setSettings({ motion: value })} />
              <span>{t.settings.motions[value]}</span>
            </label>
          ))}
        </div>
        {motion === "system" && phoneIsCalm() && <p class="small">{t.settings.calm}</p>}
      </fieldset>
      {canVibrate && <label class="line-item">
        {t.settings.vibration}
        <input type="checkbox" role="switch" checked={vibration} onChange={() => setSettings({ vibration: !vibration })} />
      </label>}
      <h2>{t.settings.streakTitle}</h2>
      <p>{t.settings.streakText}</p>
      <button class="line-item" onClick={() => go({ name: "account" })}>{t.account.title}<span class="flip"><Icon name="back" /></span></button>
      <button class="line-item" onClick={() => go({ name: "badges" })}>{t.badges.title}<span class="flip"><Icon name="back" /></span></button>
      <button class="line-item" onClick={() => go({ name: "credits" })}>{t.settings.credits}<span class="flip"><Icon name="back" /></span></button>
      <p class="version">{t.settings.version(__VERSION__)}</p>
    </main>
  );
}

export function Credits() {
  const c = t.credits;
  return (
    <main class="page">
      <button class="round" aria-label={t.back} onClick={back}><Icon name="back" /></button>
      <h1>{c.title}</h1>
      <h2>{c.words}</h2><p>{c.wordsText}</p>
      <h2>{c.facts}</h2><p>{c.factsText}</p>
      <h2>{c.questions}</h2><p>{c.questionsText}</p>
      <h2>{c.font}</h2><p>{c.fontText}</p>
      <h2>{c.code}</h2><p>{c.codeText}</p>
    </main>
  );
}
