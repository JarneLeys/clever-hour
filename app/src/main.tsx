import "@fontsource-variable/gabarito";
import { Component, render, type ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { APP_NAME } from "./config/app";
import { listenToBackButton, setBars, setUpWeb } from "./core/device";
import { watchUpdates } from "./core/update";
import { checkDay, go, start, useStore } from "./core/store";
import { gameById } from "./games/registry";
import { t } from "./i18n/en";
import { Home } from "./screens/Home";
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

  if (!ready) return <main class="page center"><p>{t.loading}</p></main>;
  if (route.name === "game") {
    const { Screen } = gameById(route.gameId);
    return <Screen key={`${route.date}/${route.gameId}`} date={route.date} />;
  }
  if (route.name === "credits") return <Credits />;
  return (
    <>
      {route.name === "home" ? <Home /> : <Settings />}
      <nav class="tabs">
        <button aria-current={route.name === "home" ? "page" : undefined} onClick={() => route.name !== "home" && history.back()}>{t.nav.today}</button>
        <button aria-current={route.name === "settings" ? "page" : undefined} onClick={() => route.name !== "settings" && go({ name: "settings" })}>{t.nav.settings}</button>
      </nav>
    </>
  );
}

render(<Guard><Root /></Guard>, document.getElementById("app")!);
start();
listenToBackButton();
setUpWeb();
watchUpdates();
setInterval(checkDay, 5_000);
document.addEventListener("visibilitychange", () => document.hidden || checkDay());
