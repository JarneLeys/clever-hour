import { App } from "@capacitor/app";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { store } from "./store";

const native = Capacitor.isNativePlatform();
const quiet = () => {};

export function buzz(kind: "tap" | "good" | "bad") {
  if (!store.settings.vibration || !native) return;
  if (kind === "tap") Haptics.impact({ style: ImpactStyle.Light }).catch(quiet);
  else
    Haptics.notification({ type: kind === "good" ? NotificationType.Success : NotificationType.Error }).catch(quiet);
}

/** Icons in the Android status bar: light on dark screens, dark on light ones. */
export function setBars(darkScreen: boolean) {
  if (native) SystemBars.setStyle({ style: darkScreen ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(quiet);
}

export function listenToBackButton() {
  if (!native) return;
  App.addListener("backButton", () => {
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (dialog) dialog.close();
    else if (store.route.name === "home") App.exitApp();
    else history.back();
  });
}
