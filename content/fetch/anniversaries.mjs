// Fetches the "On this day" lists of English Wikipedia (CC BY-SA 4.0) for every date.
import { writeFileSync } from "node:fs";
const pad = (n) => String(n).padStart(2, "0");
const bases = ["https://en.wikipedia.org/api/rest_v1/feed/onthisday", "https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday"];
const headers = { "user-agent": "CleverHour/0.1 (https://github.com/JarneLeys/clever-hour)" };
async function get(kind, m, d) {
  let why = "";
  for (let i = 0; i < 5; i++) for (const base of bases) {
    try {
      const r = await fetch(`${base}/${kind}/${pad(m)}/${pad(d)}`, { headers });
      if (r.ok) return (await r.json())[kind];
      why = `${base} ${r.status}`;
    } catch (e) { why = String(e); }
    await new Promise((ok) => setTimeout(ok, 600 * (i + 1)));
  }
  throw new Error(`${kind} ${m}/${d}: ${why}`);
}
const slim = (list) => list.map((e) => ({ y: e.year, t: e.text, p: (e.pages ?? []).slice(0, 5).map((q) => q.titles?.normalized ?? q.title) }));
const out = {};
try {
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= new Date(2028, m, 0).getDate(); d++) {
    const [s, e] = await Promise.all([get("selected", m, d), get("events", m, d)]);
    out[`${pad(m)}-${pad(d)}`] = { s: slim(s), e: slim(e) };
    await new Promise((ok) => setTimeout(ok, 150));
  }
} catch (e) { console.log(`::error::${e.message}`); process.exit(1); }
writeFileSync("content/fetch/anniversaries.json", JSON.stringify(out));
