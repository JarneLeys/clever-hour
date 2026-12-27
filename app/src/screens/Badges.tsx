import { useEffect } from "preact/hooks";
import { BADGES } from "../core/badges";
import { back, store, touch } from "../core/store";
import { t } from "../i18n/en";
import { Icon } from "../ui/Icon";

export function Badges() {
  const earned = BADGES.filter((b) => store.badges[b.id]).length;
  return (
    <main class="page">
      <button class="round" aria-label={t.back} onClick={back}><Icon name="back" /></button>
      <h1>{t.badges.title}</h1>
      <p>{t.badges.count(earned, BADGES.length)}</p>
      <ul class="badges">
        {BADGES.map(({ id, icon, game }) => {
          const [name, how] = t.badges.list[id];
          return (
            <li key={id} class={`${game ? `game-${game}` : ""} ${store.badges[id] ? "earned" : ""}`}>
              <span class="medal"><Icon name={icon} size={30} /></span>
              <b>{name}</b>
              <span>{how}</span>
              <span class="sr">{store.badges[id] ? t.badges.earned : t.badges.locked}</span>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

/** Slides in after a new badge. Does not get in the way of playing. */
export function BadgeToast() {
  const { fresh } = store;
  const clear = () => {
    store.fresh = [];
    touch();
  };
  useEffect(() => {
    if (!fresh.length) return;
    const timer = setTimeout(clear, 4500);
    return () => clearTimeout(timer);
  }, [fresh.length]);
  if (!fresh.length) return null;
  const badge = BADGES.find((b) => b.id === fresh[fresh.length - 1])!;
  return (
    <button class={`toast ${badge.game ? `game-${badge.game}` : ""}`} aria-live="polite" onClick={clear}>
      <span class="medal"><Icon name={badge.icon} size={24} /></span>
      <span><small>{fresh.length > 1 ? t.badges.several(fresh.length) : t.badges.fresh}</small><b>{fresh.length > 1 ? fresh.slice(-3).map((id) => t.badges.list[id][0]).join(", ") : t.badges.list[badge.id][0]}</b></span>
    </button>
  );
}
