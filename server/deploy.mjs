// Puts the ranking online. Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID; does nothing without them.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID) {
  console.log("::notice::The ranking is not online yet. Add the secrets CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID to deploy it.");
  process.exit(0);
}
const wrangler = (...args) => {
  try {
    return execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const text = `${error.stdout}\n${error.stderr}`.replace(/\u001b\[[\d;]*m/g, "").trim();
    console.log(`::error title=wrangler ${args.slice(0, 3).join(" ")}::${text.slice(-1200).replace(/\n/g, "%0A")}`);
    process.exit(1);
  }
};
const config = JSON.parse(readFileSync("wrangler.json", "utf8"));
const db = config.d1_databases[0];
const find = () => JSON.parse(wrangler("d1", "list", "--json")).find((d) => d.name === db.database_name)?.uuid;
let id = find();
if (!id) {
  wrangler("d1", "create", db.database_name, "--location", "weur");
  id = find();
}
db.database_id = id;
writeFileSync("wrangler.deploy.json", JSON.stringify(config));
wrangler("d1", "migrations", "apply", "DB", "--remote", "-c", "wrangler.deploy.json");
const url = wrangler("deploy", "-c", "wrangler.deploy.json").match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0];
if (!url) throw new Error("Deployed, but no workers.dev address found");
// A brand-new address can take a minute before it answers.
let up = false;
for (let i = 0; i < 24 && !up; i++) {
  up = await fetch(`${url}/v1/health`).then((r) => r.ok, () => false);
  if (!up) await new Promise((r) => setTimeout(r, 5000));
}
if (!up) throw new Error(`${url} does not answer`);
console.log(`::notice::The ranking is online at ${url}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `api=${url}\n`);
