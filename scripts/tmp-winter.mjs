import { chromium } from "playwright";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, locale: "ar-SA", timezoneId: "Asia/Riyadh" });
const page = await context.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(e.message));
await page.clock.install({ time: new Date("2026-12-14T08:00:00+03:00") });
await page.goto("https://hasss5g-cpu.github.io/jadwali/", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
const seasonRaw = await page.evaluate(async () => {
  const r = await fetch("https://raw.githubusercontent.com/hasss5g-cpu/jadwali/main/src/data/school.json?t=" + Date.now(), { cache: "no-store" });
  const d = await r.json();
  return { season: d.season, start: d.start };
});
const live = await page.evaluate(() => document.body.innerText.match(/7:30|07:30|8:15/g)?.slice(0, 5));
await page.getByRole("button", { name: "الإعدادات", exact: true }).click();
await page.waitForTimeout(500);
const settings = await page.evaluate(() => {
  const select = [...document.querySelectorAll("select")].find((s) => s.value === "winter" || s.value === "summer");
  return { season: select?.value, text: document.body.innerText.includes("شتوي") };
});
console.log(JSON.stringify({ seasonRaw, live, settings, errors }, null, 1));
await browser.close();
