// Capture populated screenshots for the user manual from a LIVE stack.
//
// IMPORTANT: ESM resolves the bare "playwright" import relative to THIS file's
// location, so run it from a dir that has playwright installed — copy it into
// SCOUT/frontend first:
//   cp docs/manual/_shoot-manual.mjs frontend/ ; cd frontend ; node _shoot-manual.mjs
//
// The production-shaped local stack (docker-compose.all.yml) has auth ON and is
// served under base path /Scout/ with no SPA history fallback, so we sign in as
// Ken (quick-select auto-hires in stub mode) and navigate via in-app clicks.
// The polished Topics / Workspace / Council / Pipeline / Company / Master shots
// are copied in from anthracite-web/public/scout; this script fills the rest.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const OUT = "C:/Users/Keny/Anthracite/SCOUT/docs/manual/img";
mkdirSync(OUT, { recursive: true });
const base = process.env.SCOUT_BASE || "http://localhost:8080";
const root = base + "/Scout/";

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});
const page = await ctx.newPage();

await page.goto(root, { waitUntil: "networkidle", timeout: 15000 }).catch(() => {});
await page.waitForTimeout(1200);

// Login screen (before authenticating).
await page.screenshot({ path: `${OUT}/login.png` });

// Sign in as Ken (quick-select).
await page.getByRole("button", { name: "Ken", exact: true }).first().click({ timeout: 5000 }).catch(() => {});
await page.waitForTimeout(2500);

const targets = [
  ["proposals", "Proposals"],
  ["debriefs", "Debriefs"],
  ["profile", "Profile"],
  ["settings", "Settings"],
];

for (const [name, label] of targets) {
  await page.getByText(label, { exact: true }).first().click({ timeout: 6000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("saved", name + ".png");
}

await browser.close();
console.log("done");
