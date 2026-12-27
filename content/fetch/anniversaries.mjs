// Fetches the "On this day" lists of English Wikipedia (CC BY-SA 4.0) for every date.
import { writeFileSync } from "node:fs";
const pad = (n) => String(n).padStart(2, "0");
const bases = ["https://en.wikipedia.org/api/rest_v1/feed/onthisday", "https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday"];
const headers = { "user-agent": "CleverHour/0.1 (https://github.com/JarneLeys/clever-hour)" };
const waits = [];
async function get(m, d) {
  let why = "";
  for (let i = 0; i < 6; i++) for (const base of bases) {
    const start = Date.now();
    try {
      const r = await fetch(`${base}/all/${pad(m)}/${pad(d)}`, { headers, signal: AbortSignal.timeout(20000) });
      if (r.ok) { const j = await r.json(); waits.push(Date.now() - start); return j; }
      why = `${new URL(base).host} ${r.status} retry-after ${r.headers.get("retry-after")}`;
    } catch (e) { why = `${new URL(base).host} ${e}`; }
    if (i === 0) console.log(`${m}/${d} ${why}`);
    await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
  }
  console.log(`::error::${m}/${d}: ${why}`);
  return null;
}
const slim = (list) => (list ?? []).map((e) => ({ y: e.year, t: e.text, p: (e.pages ?? []).slice(0, 5).map((q) => q.titles?.normalized ?? q.title) }));
const queue = [];
for (let m = 1; m <= 12; m++) for (let d = 1; d <= new Date(2028, m, 0).getDate(); d++) queue.push([m, d]);
const out = {};
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let next; (next = queue.shift()); ) {
    const [m, d] = next;
    const day = await get(m, d);
    if (day) out[`${pad(m)}-${pad(d)}`] = { s: slim(day.selected), e: slim(day.events) };
  }
}));
waits.sort((a, b) => a - b);
console.log(`::notice::${Object.keys(out).length} days, median ${waits[waits.length >> 1]} ms`);
writeFileSync("content/fetch/anniversaries.json", JSON.stringify(Object.fromEntries(Object.entries(out).sort())));
