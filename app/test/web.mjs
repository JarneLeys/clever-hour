// Plays the built site in a real browser engine. Usage: node test/web.mjs webkit|chromium
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as playwright from "playwright";

const engine = process.argv[2] ?? "webkit";
const root = fileURLToPath(new URL("../../site/dist", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
const seen = [];
const server = createServer((req, res) => {
  seen.push(req.url);
  let file = join(root, new URL(req.url, "http://x").pathname);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(8123, "127.0.0.1", ok));

const failures = [];
process.on("uncaughtException", (e) => { console.log(`::error::${e.message.replaceAll("\n", " ").slice(0, 600)}`); process.exit(1); });
const check = (name, good) => { console.log(good ? "PASS" : "FAIL", name); if (!good) { failures.push(name); if (process.env.CI) console.log(`::error::${engine}: ${name}`); } };
const shots = fileURLToPath(new URL("../../shots", import.meta.url));
mkdirSync(shots, { recursive: true });

const browser = await playwright[engine].launch({ executablePath: process.env.BROWSER_PATH });
for (const device of ["iPhone SE", "iPhone 15 Pro"]) {
  const { defaultBrowserType, ...options } = playwright.devices[device];
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("pageerror", (e) => check(`${device}: ${e.message}`, false));
  const shot = (name) => page.screenshot({ path: join(shots, `${engine}-${device.replaceAll(" ", "-")}-${name}.png`) });

  const open = new Set();
  page.on("request", (r) => open.add(r.url()));
  for (const end of ["requestfinished", "requestfailed"]) page.on(end, (r) => open.delete(r.url()));
  await page.goto("http://127.0.0.1:8123/", { waitUntil: "commit" }).catch((e) => { throw new Error(`${e.message} | open: ${[...open]} | server saw: ${seen}`); });
  await page.waitForLoadState("load", { timeout: 15000 }).catch(() => console.log(`::warning::${engine} ${device}: load never fired, open: ${[...open]} | server saw: ${seen}`));
  check(`${device}: site offers iPhone, not the APK`, (await page.getByText("Open on iPhone", { exact: true }).isVisible()) && !(await page.getByText("Download for Android").isVisible()));
  await shot("site");
  await page.getByText("Open on iPhone", { exact: true }).click();
  await page.getByText("Play Five").waitFor();
  check(`${device}: Home Screen hint`, await page.locator(".hint").evaluate((el) => el.getBoundingClientRect().bottom <= document.querySelector(".tabs").getBoundingClientRect().top));
  await page.waitForTimeout(500);
  await shot("home");
  await page.getByText("Play Five").tap();
  await page.getByText("Got it").tap();
  for (const key of [..."stair", "enter"]) await page.locator(`[data-key=${key}]`).tap();
  await page.waitForTimeout(1300);
  const marked = () => page.locator(".board .tile.hit, .board .tile.near, .board .tile.miss").count();
  check(`${device}: guess is marked`, (await marked()) === 5);
  const [board, keys] = [await page.locator(".board").boundingBox(), await page.locator(".keys").boundingBox()];
  check(`${device}: board and keyboard fit`, board.y > 50 && board.y + board.height <= keys.y && keys.y + keys.height <= page.viewportSize().height + 1);
  await shot("five");
  await page.goBack();
  await page.getByText("Continue Five").waitFor();
  await page.reload();
  check(`${device}: progress kept`, await page.getByText("Continue Five").waitFor({ timeout: 5000 }).then(() => true, () => false));
  if (device === "iPhone SE") {
    const cached = await page.evaluate(() => Promise.race([navigator.serviceWorker?.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 8000))]));
    check(`${device}: service worker ready`, cached === true);
  } else {
    await page.evaluate(() => navigator.serviceWorker?.ready);
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
    await page.reload().catch(() => {});
    check(`${device}: opens without a server`, await page.getByText("Continue Five").waitFor({ timeout: 5000 }).then(() => true, () => false));
  }
  await context.close();
}
await browser.close();
if (failures.length) process.exit(1);
process.exit(0);
