import { webkit, devices } from "playwright"; import { createServer } from "node:http";
const s = createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end("<h1>hi</h1>"); }); await new Promise((o) => s.listen(4190, o));
const say = (m) => console.log("::notice::" + m.replaceAll("\n", " ").slice(0, 300));
const b = await webkit.launch(); say("version " + b.version());
const cases = { plain: {}, se: devices["iPhone SE"], p15: devices["iPhone 15 Pro"], mobile: { isMobile: true }, touch: { hasTouch: true }, noServiceWorker: { ...devices["iPhone 15 Pro"], serviceWorkers: "block" } };
for (const [n, o] of Object.entries(cases)) { const { defaultBrowserType, ...x } = o; const c = await b.newContext(x); const p = await c.newPage();
  for (const u of ["http://127.0.0.1:4190/", "http://localhost:4190/"]) await p.goto(u, { timeout: 8000 }).then(() => say(`${n} ${u} ok`), (e) => say(`${n} ${u} ${e.message.slice(0, 80)}`)); await c.close().catch(() => {}); }
process.exit(0);
