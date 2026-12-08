import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");
const baseUrl = process.env.PREVIEW_BASE_URL ?? "http://localhost:3000";
const outputDir = resolve(projectRoot, "public/previews");
const registry = readFileSync(resolve(projectRoot, "src/lib/component-registry.ts"), "utf8");
const allIds = [...new Set(Array.from(registry.matchAll(/id: "([^"]+)"/g)).map((match) => match[1]))];

// Optional CLI filter: `node capture-home-previews.mjs gradient-gummy-bear`
// regenerates only those posters. With no args it captures every component.
const requested = process.argv.slice(2);
const ids = requested.length ? allIds.filter((id) => requested.includes(id)) : allIds;

if (ids.length === 0) {
  throw new Error("No component ids to capture.");
}

// Cards sit on the design-system gray (--jitter-card). Capture posters on that
// gray so transparent (e.g. WebGL) previews blend into the card, not show a box.
const captureBackground = "#f2f2f4";

mkdirSync(outputDir, { recursive: true });

function previewPath(id) {
  return resolve(outputDir, `${id}.png`);
}

// The Next.js dev-tools indicator ("N · 1 Issue") renders into <nextjs-portal>
// custom elements. Because captures run against the dev server, it would
// otherwise be baked into every poster. Hide any dev overlay before shooting.
function hideDevOverlay(page) {
  return page.evaluate(() => {
    for (const el of document.querySelectorAll("nextjs-portal")) {
      el.style.display = "none";
    }
  });
}

async function prepareCapturePage(page) {
  await page.evaluate((bg) => {
    document.body.style.background = bg;
    // The detail-page <main> carries the white --jitter-bg, which would cover
    // the body color behind a transparent (e.g. WebGL) preview. Force it to the
    // capture background so those posters match the gray gallery.
    const main = document.querySelector("main");
    if (main) main.style.background = bg;
    const reveals = Array.from(document.querySelectorAll(".am-reveal"));
    if (reveals[0]) reveals[0].style.display = "none";
    if (reveals[1]) {
      reveals[1].style.padding = "0";
      reveals[1].style.animation = "none";
      reveals[1].style.opacity = "1";
      reveals[1].style.transform = "none";
    }
    const root = document.querySelector("body > div");
    if (root) root.style.height = "100vh";
    // The site reserves a scrollbar gutter, which would leave a strip of
    // page down the poster's right edge.
    document.documentElement.style.overflow = "hidden";
    document.documentElement.style.scrollbarGutter = "auto";
  }, captureBackground);
}

// Setting document.body is not enough on its own: the detail page's
// ComponentStage paints its own opaque surface on top of it. Use the stage's
// own Shift+G affordance to put it on --jitter-card, so transparent (e.g.
// WebGL) previews blend into the gray card instead of baking in a white box.
// Must run after hydration — before that the stage has no keydown listener.
function setStageGray(page) {
  return page.keyboard.press("Shift+G");
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 960, height: 1200 },
  deviceScaleFactor: 1,
});

try {
  for (const id of ids) {
    await page.goto(`${baseUrl}/components/${id}`, { waitUntil: "domcontentloaded" });
    if (id === "digital-stress-reliever") {
      // The gallery and the WebGL fallback share this transparent still.
      const bunny = page.getByRole("button", { name: "Squeeze the 3D bunny" });
      await bunny.locator(":scope:enabled canvas").waitFor();
      await hideDevOverlay(page);
      await bunny.locator("canvas").screenshot({
        path: previewPath(id),
        omitBackground: true,
        animations: "disabled",
        style: "html, body, main, main > div { background: transparent !important; transition: none !important; }",
      });
      console.log(`captured ${id}`);
      continue;
    }
    await prepareCapturePage(page);
    if (id === "voice-bloom") {
      await page.getByRole("button", { name: "Start voice input" }).click();
      await page.waitForTimeout(3200);
    } else if (id === "sticker-peel") {
      // Keep the landscape demo centered in the gallery card's portrait crop.
      const back = page.getByRole("button", { name: "Back to the homepage" });
      await back.evaluate((button) => {
        const host = button.parentElement.parentElement;
        host.style.height = "680px";
        host.parentElement.style.padding = "0 24px";
        host.parentElement.style.alignItems = "center";
        host.parentElement.style.animation = "none";
      });
      await page.getByRole("button", { name: /sticker in the tray/ }).first().waitFor();
      await page.waitForTimeout(1300);
      for (const name of ["Tiny joys", "Tea first", "Read slowly"]) {
        await page.getByRole("button", { name: new RegExp(`^${name} sticker in the tray`) }).press("Enter");
        await page.waitForTimeout(1300);
      }
      await page.evaluate(() => document.activeElement?.blur());
      await page.mouse.move(2, 2);
      await page.waitForTimeout(600);
    } else if (id === "agent-pals") {
      // The live card shows the pill at 1.4x on a 960 x 760 stage cropped to
      // 4:5, which is 2.21x on this 960 x 1200 poster.
      await page.locator(".ap-root").evaluate((root) => {
        root.style.zoom = "2.21";
      });
      await page.waitForTimeout(1400);
    } else if (id === "stamp-tracker") {
      // The poster is the Week view at rest, once the cards have risen into place.
      await page.waitForSelector('[role="tab"]');
      await page.waitForTimeout(1200);
      await page.getByRole("tab", { name: "Week" }).click();
      await page.evaluate(() => document.activeElement?.blur());
      await page.mouse.move(2, 2);
      await page.waitForTimeout(900);
    } else {
      // halftone-bloom opens collapsed, so the poster has to open it — and it
      // spends its first seconds part-lit, so shoot during the hold with the
      // moon full. Wait for hydration first: clicking a server-rendered button
      // before React has attached only moves focus, and the poster comes out
      // collapsed with a focus ring on it.
      if (id === "halftone-bloom") {
        const isOpen = () =>
          page.evaluate(
            () => document.querySelector('[aria-controls$="-moon"]')?.getAttribute("aria-expanded") === "true",
          );
        // Retry rather than click once and hope: a single click can land in the
        // window before React has attached its handler, which moves focus and
        // nothing else. Clicking again after hydration is harmless.
        for (let attempt = 0; attempt < 12 && !(await isOpen()); attempt += 1) {
          await page.waitForTimeout(400);
          await page.getByRole("button", { name: "Show the moon" }).click();
        }
        if (!(await isOpen())) throw new Error("halftone-bloom did not expand");
        await page.evaluate(() => document.activeElement?.blur());
      }
      // Components whose poster wants a specific moment rather than "shortly
      // after mount".
      const settle = { "gradient-gummy-bear": 2400, "halftone-bloom": 4200, "liquid-chrome-agent": 2000 };
      await page.waitForTimeout(settle[id] ?? 1400);
      // Its timing depends on frame rate, so wait for the moment itself: the
      // first line fully said and the reply waiting.
      if (id === "liquid-chrome-agent") {
        await page.getByRole("button", { name: "Get me to work" }).waitFor({ timeout: 30000 });
        await page.waitForTimeout(500);
      }
    }
    // Shift+G toggles, and these stages already start gray.
    if (id !== "sticker-peel" && id !== "agent-pals") await setStageGray(page);
    await page.waitForTimeout(400);
    await hideDevOverlay(page);
    await page.screenshot({
      path: previewPath(id),
      clip: { x: 0, y: 0, width: 960, height: 1200 },
    });
    console.log(`captured ${id}`);
  }
} finally {
  await browser.close();
}
