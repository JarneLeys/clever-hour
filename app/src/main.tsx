import "@fontsource-variable/gabarito";
import { Component, render, type ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { APP_NAME } from "./config/app";
import { calm, watchMotion } from "./core/motion";
import { loadOptions, watchLogin } from "./core/account";
import { watchRanking } from "./core/ranking";
import { listenToBackButton, setBars, setUpWeb } from "./core/device";
import { watchUpdates } from "./core/update";
import { checkDay, openTab, start, touch, useStore } from "./core/store";
import { gameById } from "./games/registry";
import { t } from "./i18n/en";
import { Home } from "./screens/Home";
import { Account } from "./screens/Account";
import { SavePrompt } from "./screens/SavePrompt";
import { Ranking } from "./screens/Ranking";
import { Credits, Settings } from "./screens/Settings";
import "./styles.css";

document.title = APP_NAME;

class Guard extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main class="page center">
        <h1>{t.error.title}</h1>
        <p>{t.error.text}</p>
        <button class="big" onClick={() => location.reload()}>{t.error.retry}</button>
      </main>
    );
  }
}

function Root() {
  const { ready, route, settings } = useStore();
  const systemDark = matchMedia("(prefers-color-scheme: dark)");

  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === "dark" || (settings.theme === "system" && systemDark.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document.documentElement.dataset.screen = route.name === "game" ? route.gameId : "paper";
      setBars(dark || route.name === "game");
    };
    apply();
    systemDark.addEventListener("change", apply);
    return () => systemDark.removeEventListener("change", apply);
  }, [settings.theme, route]);

  document.documentElement.dataset.motion = calm() ? "off" : "on";

  if (!ready) return <main class="page center"><p>{t.loading}</p></main>;
  if (route.name === "game") {
    const { Screen } = gameById(route.gameId);
    return <Screen key={`${route.date}/${route.gameId}`} date={route.date} />;
  }
  if (route.name === "credits") return <Credits />;
  if (route.name === "account") return <Account />;
  return (
    <>
      {route.name === "home" ? <Home /> : route.name === "ranking" ? <Ranking /> : <Settings />}
      <SavePrompt />
      <nav class="tabs">
        {(["home", "ranking", "settings"] as const).map((name) => (
          <button key={name} aria-current={route.name === name ? "page" : undefined} onClick={() => openTab(name)}>{t.nav[name]}</button>
        ))}
      </nav>
    </>
  );
}

render(<Guard><Root /></Guard>, document.getElementById("app")!);
start().then(() => {
  watchRanking();
  watchLogin();
  void loadOptions();
});
watchMotion(touch);
listenToBackButton();
setUpWeb();
watchUpdates();
setInterval(checkDay, 5_000);
document.addEventListener("visibilitychange", () => document.hidden || checkDay());
