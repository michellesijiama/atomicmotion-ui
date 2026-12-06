#!/usr/bin/env node
// Captures the covers the root README features (docs/images/covers/<id>.png):
// each gallery card's artwork exactly as the home page draws it, on the card
// gray with its rounded corners, so the README grid matches the website.
// Covers the README no longer features are removed.
//
// Run against a running gallery from the repo root:
//   npm run dev                      # in another terminal
//   npm run capture:readme-covers
//
// Set PREVIEW_BASE_URL to capture from another host, for example the live site.
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { featuredEntries } from "./generate-component-readmes.mjs";
import { readRegistry } from "./lib/registry.mjs";

const baseUrl = process.env.PREVIEW_BASE_URL ?? "http://localhost:3000";
const outputDir = resolve("docs/images/covers");
const entries = featuredEntries(readRegistry().entries);
mkdirSync(outputDir, { recursive: true });
for (const file of readdirSync(outputDir)) {
  if (!entries.some((entry) => file === `${entry.id}.png`)) rmSync(resolve(outputDir, file));
}

const browser = await chromium.launch();
// Reduced motion makes every card show its poster, so covers are repeatable.
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
const page = await context.newPage();

try {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

  for (const entry of entries) {
    const path = resolve(outputDir, `${entry.id}.png`);
    const artwork = page.locator(`a[href="/components/${entry.id}"]`).locator("xpath=preceding-sibling::div[1]");
    await artwork.scrollIntoViewIfNeeded();
    await artwork.locator("img, video").first().evaluate(async (media) => {
      if (media instanceof HTMLImageElement && !media.complete) await new Promise((done) => { media.onload = media.onerror = done; });
    });
    await page.waitForTimeout(300);
    await artwork.screenshot({ path, omitBackground: true });
    console.log(`captured ${entry.id}`);
  }
} finally {
  await browser.close();
}
