import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const OUT = "C:/Users/Keny/Anthracite/SCOUT/_shots";
mkdirSync(OUT, { recursive: true });

const base = "http://localhost:5180";
const pages = [
  ["inbox", "/"],
  ["browse", "/browse"],
  ["pipeline", "/tracker"],
  ["council", "/analysis"],
  ["proposals", "/proposals"],
  ["team-room", "/desk"],
  ["debriefs", "/debriefs"],
  ["company", "/org"],
  ["profile", "/profile"],
  ["settings", "/settings"],
];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

for (const [name, route] of pages) {
  try {
    await page.goto(base + route, { waitUntil: "networkidle", timeout: 7000 });
  } catch {
    /* backend down -> network never idles; continue anyway */
  }
  await page.waitForTimeout(1600);
  const file = `${OUT}/scout-${name}.png`;
  await page.screenshot({ path: file });
  console.log("saved", file);
}

await browser.close();
console.log("done");
