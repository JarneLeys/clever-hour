import { Capacitor } from "@capacitor/core";
import { SITE_URL } from "../config/app";
import { sync } from "./ranking";
import { setApi, store, touch } from "./store";
import { isNewer } from "./version";

declare const __VERSION__: string;

/** Asks the website for the newest version and the address of the ranking. Sends nothing about the player. */
async function askSite() {
  try {
    const answer = await fetch(`${SITE_URL}version.json`, { cache: "no-store" });
    const { version, apk, api } = (await answer.json()) as { version: string; apk: string; api?: string | null };
    store.update = Capacitor.isNativePlatform() && isNewer(version, __VERSION__) ? apk : null;
    if (!import.meta.env.VITE_API) setApi(api ?? null);
    void sync();
    touch();
  } catch {
    // Offline, or the site is away: the games work without it.
  }
}

/** Web version: the service worker fetches a new version. Show it as soon as no game is open. */
function watchWeb() {
  const worker = navigator.serviceWorker;
  if (!worker || !import.meta.env.PROD) return;
  let had = !!worker.controller;
  let waiting = false;
  const reload = () => {
    if (waiting && store.route.name !== "game") location.reload();
  };
  worker.addEventListener("controllerchange", () => {
    if (had) waiting = true;
    had = true;
    reload();
  });
  addEventListener("popstate", () => setTimeout(reload));
  worker.register("./sw.js", { updateViaCache: "none" }).catch(() => {});
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) worker.getRegistration().then((r) => r?.update()).catch(() => {});
  });
}

export function watchUpdates() {
  if (!Capacitor.isNativePlatform()) watchWeb();
  askSite();
  let last = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || Date.now() - last < 3_600_000) return;
    last = Date.now();
    askSite();
  });
}
