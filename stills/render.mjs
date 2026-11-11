// Renders each still page to a 1920x1200 webp in ../media/.
//
//   node render.mjs                 every *.html here -> out/<name>.png + ../media/<name>.webp
//   node render.mjs hass-aula ...   only those stills
//   node render.mjs --png-only      skip the webp step (for previewing)
import { chromium } from "playwright-core";
import ffmpegPath from "ffmpeg-static";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pngOnly = args.includes("--png-only");
const picked = args.filter((a) => !a.startsWith("--"));
const names = picked.length
  ? picked
  : readdirSync(here).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5));
const out = join(here, "out");
mkdirSync(out, { recursive: true });

// Use the Chromium that Playwright already downloaded.
const cache = join(homedir(), ".cache", "ms-playwright");
const build = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().at(-1);
const browser = await chromium.launch({ executablePath: join(cache, build, "chrome-linux64", "chrome") });
const page = await browser.newPage({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 2 });
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.error(`  console ${m.type()}: ${m.text()}`); });
page.on("pageerror", (e) => console.error("  page error:", e.message));

for (const name of names) {
  await page.goto(pathToFileURL(join(here, `${name}.html`)).href);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
  });
  const png = join(out, `${name}.png`);
  await page.screenshot({ path: png });
  if (!pngOnly) {
    const webp = join(here, "..", "media", `${name}.webp`);
    execFileSync(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", "-i", png,
      "-c:v", "libwebp", "-quality", "88", "-compression_level", "6", webp]);
    console.log(`wrote media/${name}.webp`);
  } else {
    console.log(`wrote out/${name}.png`);
  }
}
await browser.close();
