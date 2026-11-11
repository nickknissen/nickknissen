// Renders index.html to an H.264 mp4, frame by frame.
//
//   node render.mjs                 full render  -> out/roadscout.mp4 (+ poster)
//   node render.mjs --stills 1,5,9  PNG stills at those seconds -> out/stills/
//
// Each output frame is the average of SUB sub-frames spread across the shutter
// interval, which gives fast moves real motion blur.
import { chromium } from "playwright-core";
import ffmpegPath from "ffmpeg-static";
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf("--" + name); return i < 0 ? fallback : args[i + 1]; };

const FPS = +flag("fps", 30);
const SUB = +flag("sub", 4);          // sub-frames per output frame
const SHUTTER = +flag("shutter", 0.5); // fraction of the frame interval the shutter is open
const W = 1920, H = 1080;
const OUT_W = +flag("width", 1920);
const out = join(here, "out");
mkdirSync(join(out, "stills"), { recursive: true });

// Use the Chromium that Playwright already downloaded.
const cache = join(homedir(), ".cache", "ms-playwright");
const build = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().at(-1);
const browser = await chromium.launch({ executablePath: join(cache, build, "chrome-linux64", "chrome") });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; });
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.error("console:", m.text()); });
await page.goto(pathToFileURL(join(here, "index.html")).href);
await page.waitForFunction("window.READY === true");
const duration = await page.evaluate("window.DURATION");

const shoot = async (t, opts) => { await page.evaluate((s) => window.seek(s), t); return page.screenshot(opts); };

const stills = flag("stills");
if (stills) {
  for (const s of stills.split(",")) {
    await shoot(+s, { path: join(out, "stills", `t${(+s).toFixed(2).padStart(5, "0")}.png`) });
  }
  await browser.close();
  process.exit();
}

const frames = Math.round(duration * FPS);
const file = join(out, "roadscout.mp4");
const filters = [];
if (SUB > 1) filters.push(`tmix=frames=${SUB}`, `framestep=${SUB}`);
if (OUT_W !== W) filters.push(`scale=${OUT_W}:-2:flags=lanczos`);
const ff = spawn(ffmpegPath, [
  "-y", "-loglevel", "error",
  "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS * SUB), "-i", "-",
  ...(filters.length ? ["-vf", filters.join(",")] : []),
  "-r", String(FPS), "-an",
  "-c:v", "libx264", "-preset", "slow", "-crf", flag("crf", "21"),
  "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart",
  file,
], { stdio: ["pipe", "inherit", "inherit"] });
const done = new Promise((res, rej) => ff.on("close", (c) => (c ? rej(new Error("ffmpeg exited " + c)) : res())));

const started = Date.now();
for (let f = 0; f < frames; f++) {
  for (let s = 0; s < SUB; s++) {
    const t = (f + (SUB > 1 ? (s / SUB) * SHUTTER : 0)) / FPS;
    const jpg = await shoot(t, { type: "jpeg", quality: 96 });
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  if (f % 30 === 0) console.log(`${f}/${frames} frames  ${((Date.now() - started) / 1000).toFixed(0)}s`);
}
ff.stdin.end();
await done;

// Poster: the finished lockup.
await shoot(+flag("poster", await page.evaluate("window.POSTER")), { path: join(out, "poster.png") });
await browser.close();
console.log("wrote", file);
