import type { Day } from "../../../shared/days";
import type { GameId } from "../config/app";

/** Bump when stored data changes shape, and add a step to `migrate`. Never delete user data there. */
const DB_VERSION = 1;

export interface Play {
  date: Day;
  gameId: GameId;
  state: unknown;
  status: "playing" | "done";
  score: number | null;
  /** Archive games never count toward the streak or the ranking. */
  mode: "daily" | "archive";
  updatedAt: number;
}

export interface Settings {
  theme: "system" | "light" | "dark";
  vibration: boolean;
}

export interface Meta {
  settings: Settings;
  /** Game on screen, so a game that was open at midnight can still be finished. */
  open: { date: Day; gameId: GameId } | null;
  helpSeen: GameId[];
}

function migrate(db: IDBDatabase, from: number) {
  if (from < 1) {
    db.createObjectStore("plays", { keyPath: ["date", "gameId"] });
    db.createObjectStore("meta");
  }
}

const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

let db: IDBDatabase | null = null;

export async function openDb(): Promise<{ plays: Play[]; meta: Partial<Meta> }> {
  const request = indexedDB.open("clever-hour", DB_VERSION);
  request.onupgradeneeded = (event) => migrate(request.result, event.oldVersion);
  db = await settle(request);
  const tx = db.transaction(["plays", "meta"]);
  const metaStore = tx.objectStore("meta");
  const [plays, keys, values] = await Promise.all([
    settle(tx.objectStore("plays").getAll() as IDBRequest<Play[]>),
    settle(metaStore.getAllKeys()),
    settle(metaStore.getAll()),
  ]);
  return { plays, meta: Object.fromEntries(keys.map((key, i) => [key, values[i]])) };
}

export function savePlay(play: Play): void {
  db?.transaction("plays", "readwrite").objectStore("plays").put(play);
}

export function saveMeta<K extends keyof Meta>(key: K, value: Meta[K]): void {
  db?.transaction("meta", "readwrite").objectStore("meta").put(value, key);
}
