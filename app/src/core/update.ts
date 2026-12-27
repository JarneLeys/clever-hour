import { Capacitor, registerPlugin } from "@capacitor/core";
import { SITE_URL } from "../config/app";
import { loadOptions } from "./account";
import { sync } from "./ranking";
import { setApi, store, touch, type Update } from "./store";
import { isNewer } from "./version";

declare const __VERSION__: string;

const playing = () => store.route.name === "game" || store.route.name === "run";

interface Updater {
  prepare(options: { url: string; sha256: string }): Promise<void>;
  install(): Promise<void>;
  installLater(): Promise<void>;
}
const updater = registerPlugin<Updater>("Updater");

interface Latest { version: string; apk: string; sha256?: string | null; api?: string | null }

/** Asks the website for the newest version and the address of the ranking. Sends nothing about the player. */
async function askSite() {
  try {
    const answer = await fetch(`${SITE_URL}version.json`, { cache: "no-store" });
    const latest = (await answer.json()) as Latest;
    if (!import.meta.env.VITE_API) setApi(latest.api ?? null);
    void sync();
    void loadOptions();
    if (Capacitor.isNativePlatform() && isNewer(latest.version, __VERSION__)) void fetchUpdate(latest);
  } catch {
    // Offline, or the site is away: the games work without it.
  }
}

async function fetchUpdate({ version, apk, sha256 }: Latest) {
  if (store.update?.version === version && store.update.state !== "failed") return;
  const set = (state: Update["state"]) => {
    store.update = { version, apk, state };
    touch();
  };
  set("loading");
  try {
    await updater.prepare({ url: apk, sha256: sha256 ?? "" });
    set("ready");
  } catch {
    set("failed");
  }
}

/** Opens Android's install screen. */
export async function installUpdate() {
  const { update } = store;
  try {
    await updater.install();
  } catch {
    if (update) store.update = { ...update, state: "failed" };
    touch();
  }
}

/** Web version: the service worker fetches a new version. Show it as soon as no game is open. */
function watchWeb() {
  const worker = navigator.serviceWorker;
  if (!worker || !import.meta.env.PROD) return;
  let had = !!worker.controller;
  let waiting = false;
  const reload = () => {
    if (waiting && !playing()) location.reload();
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
    // Newer Android versions install by themselves when nobody is playing.
    if (document.hidden && store.update?.state === "ready" && !playing()) void updater.installLater();
    if (document.hidden || Date.now() - last < 900_000) return;
    last = Date.now();
    askSite();
  });
}
