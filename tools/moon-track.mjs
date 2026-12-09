// Fluidité de la lune (session 6) : caméra fixe, nuit ; le cycle avance d'un pas fixe par image (comme × 8 à
// 60 i/s), capture de la moitié haute droite à chaque image, barycentre de la luminosité (au-dessus de 70) en x.
// Une lune calée sur la grille avance par sauts d'une case ; une lune qui glisse avance d'un pas régulier.
//   node tools/moon-track.mjs <html> [--frames 90]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const frames = args.includes('--frames') ? +args[args.indexOf('--frames') + 1] : 90;
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto(pathToFileURL(path.resolve(args[0])).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate(() => {
  __sakura.afk = false; __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature, .hud, #regrow, #afk { visibility: hidden !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.cycles.day = 0.74; __sakura.petalsEnabled = false;
});
await page.waitForTimeout(3000);
const clip = { x: 800, y: 0, width: 800, height: 450 };
const xs = [];
for (let f = 0; f < frames; f++) {
  await page.evaluate(async () => { __sakura.cycles.day += 8 / 60 / 240; await __sakura.nextFrame(); await __sakura.nextFrame(); });
  const b64 = (await page.screenshot({ clip })).toString('base64');
  xs.push(await page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
    const g = cv.getContext('2d'); g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let sx = 0, n = 0;
    for (let i = 0; i < px.length; i += 4) {
      const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      if (l > 70) { const w = (l - 70) ** 2; sx += ((i / 4) % bmp.width) * w; n += w; }
    }
    return n ? sx / n : null;
  }, b64));
}
await browser.close();
const d = xs.slice(1).map((x, i) => x - xs[i]);
const mean = d.reduce((s, v) => s + v, 0) / d.length;
const sd = Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / d.length);
const tot = d.reduce((s, v) => s + Math.abs(v), 0), jumps = d.filter((v) => Math.abs(v) > 1.5).reduce((s, v) => s + Math.abs(v), 0);
console.log(JSON.stringify({ meanStep: +mean.toFixed(3), sd: +sd.toFixed(3), ratio: +(sd / Math.abs(mean)).toFixed(2),
  jumpShare: +(jumps / tot).toFixed(2), maxStep: +Math.max(...d.map(Math.abs)).toFixed(2), steps: d.slice(0, 40).map((v) => +v.toFixed(2)) }));
