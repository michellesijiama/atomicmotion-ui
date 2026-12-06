#!/usr/bin/env node
// Captures the cover the root README shows for each component
// (docs/images/covers/<id>.png): the gallery card's artwork exactly as the
// home page draws it, on the card gray with its rounded corners, so the
// README grid matches the website.
//
// Run against a running gallery from the repo root:
//   npm run dev                      # in another terminal
//   npm run capture:readme-covers    # every component
//   npm run capture:readme-covers -- liquid-chrome-agent
//
// Set PREVIEW_BASE_URL to capture from another host, for example the live site.
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { readRegistry } from "./lib/registry.mjs";

const baseUrl = process.env.PREVIEW_BASE_URL ?? "http://localhost:3000";
const outputDir = resolve("docs/images/covers");
const requested = process.argv.slice(2);
const entries = readRegistry().entries.filter((entry) => !requested.length || requested.includes(entry.id));
if (!entries.length) throw new Error("No component ids to capture.");
mkdirSync(outputDir, { recursive: true });

// A gallery card at the home page's four-column width, captured at 2x.
const CARD = { width: 354, height: 442.5, radius: 15, background: "#f2f2f4" };

const browser = await chromium.launch();
// Reduced motion makes every card show its poster, so covers are repeatable.
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
const page = await context.newPage();

try {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

  for (const entry of entries) {
    const path = resolve(outputDir, `${entry.id}.png`);
    if (entry.hidden) {
      // Hidden entries have no gallery card, so draw the same card around
      // their poster, inset the way the gallery insets a still.
      const poster = readFileSync(`public/previews/${entry.id}.png`).toString("base64");
      const card = await context.newPage();
      await card.setContent(`<body style="margin:0;background:transparent"><div id="card" style="width:${CARD.width}px;height:${CARD.height}px;border-radius:${CARD.radius}px;background:${CARD.background};overflow:hidden;display:grid;place-items:center"><img src="data:image/png;base64,${poster}" style="width:100%;height:100%;object-fit:contain;transform:scale(0.63)"></div></body>`);
      await card.locator("#card").screenshot({ path, omitBackground: true });
      await card.close();
    } else {
      const artwork = page.locator(`a[href="/components/${entry.id}"]`).locator("xpath=preceding-sibling::div[1]");
      await artwork.scrollIntoViewIfNeeded();
      await artwork.locator("img, video").first().evaluate(async (media) => {
        if (media instanceof HTMLImageElement && !media.complete) await new Promise((done) => { media.onload = media.onerror = done; });
      });
      await page.waitForTimeout(300);
      await artwork.screenshot({ path, omitBackground: true });
    }
    console.log(`captured ${entry.id}`);
  }
} finally {
  await browser.close();
}
