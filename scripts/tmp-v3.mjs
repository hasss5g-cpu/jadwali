import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: "ar-SA" });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("https://hasss5g-cpu.github.io/jadwali/", { waitUntil: "networkidle" });
const info = await page.evaluate(() => {
  const v3 = JSON.parse(localStorage.getItem("jadwali:data:v3") || "{}");
  const v2 = localStorage.getItem("jadwali:data:v2");
  return { v3Lessons: v3.lessons?.length, v3Assignments: v3.assignments?.length, v2Still: Boolean(v2) };
});
await page.getByRole("button", { name: "الجدول العام", exact: true }).click();
await page.waitForTimeout(700);
const cell = await page.evaluate(() => {
  const row = [...document.querySelectorAll(".master--teacher tbody tr")].find((tr) => (tr.textContent || "").includes("منصور"));
  return row?.querySelector("td")?.textContent?.replace(/\s+/g, " ").trim();
});
await page.getByRole("button", { name: "الجدول", exact: true }).click();
await page.waitForTimeout(500);
const badge = (await page.locator("main .badge").first().textContent())?.trim();
console.log(JSON.stringify({ info, cell, badge, errors }, null, 1));
await browser.close();
