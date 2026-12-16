// Vidéo de 5 s de rotation AFK depuis la vue de départ, de jour (Playwright recordVideo, webm), pour une variante.
// La rotation tourne en temps réel (10 °/s, comme pour l'utilisateur) ; l'enregistrement couvre toute la page,
// puis seules les 5 s à pleine vitesse sont gardées (ffmpeg fourni avec Playwright, VP9 de haute qualité).
//   node tools/afk-video.mjs <html> <sortie.webm> [--set 'k=v,…'] [--day 0.25] [--seconds 5]
//        [--fixed n --speed s]   d'abord n s à caméra fixe, cycle jour/nuit en marche × s (la lune avance), puis la rotation
//        (--seconds 0 : pas de rotation ; ex. l'aube : --day 0.93 --fixed 6 --speed 8 --seconds 0)
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeVariant, parseSets } from './variant-html.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const [htmlArg, outArg] = args;
const seconds = +opt('--seconds', '5');
const html = makeVariant(path.resolve(htmlArg), parseSets(opt('--set', '')), 'video');
const out = path.resolve(outArg);
fs.mkdirSync(path.dirname(out), { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sakura-video-'));
const ffmpeg = (() => {
  const base = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const f = path.join(base, d, 'ffmpeg-win64.exe');
    if (d.startsWith('ffmpeg') && fs.existsSync(f)) return f;
  }
  return 'ffmpeg';
})();

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1, recordVideo: { dir: tmp, size: { width: 1600, height: 900 } } });
const page = await ctx.newPage();
await page.goto(pathToFileURL(html).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate((d) => {
  __sakura.afk = false;
  __sakura.finishGrowth();
  document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature, .hud, #regrow, #afk { visibility: hidden !important; transition: none !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.cycles.day = d;
  __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false;
}, +opt('--day', '0.25'));
await page.waitForTimeout(3000);
const fixed = +opt('--fixed', '0');
let tStart;
if (fixed > 0) {
  // caméra fixe, cycle en marche (accéléré) : la lune avance dans le ciel
  await page.evaluate((s) => { __sakura.cycles.speed = s; __sakura.cycles.paused = false; }, +opt('--speed', '8'));
  tStart = Date.now();
  await page.waitForTimeout(fixed * 1000);
  // (--seconds 0 : caméra fixe seulement, sans rotation ensuite : vidéo de l'aube, session 7)
  if (seconds > 0) await page.evaluate(() => { __sakura.cycles.paused = true; __sakura.afk = true; __sakura.afkFixedDt = 0; __sakura.setManualAfk(true); });
} else {
  await page.evaluate(() => { __sakura.afk = true; __sakura.afkFixedDt = 0; __sakura.setManualAfk(true); });
  await page.waitForTimeout(3500); // montée en vitesse
  tStart = Date.now();
}
const f0 = await page.evaluate(() => __sakura.stats.frames);
await page.waitForTimeout(seconds * 1000);
const f1 = await page.evaluate(() => __sakura.stats.frames);
const fps = (f1 - f0) / seconds;
const total = fixed + seconds;
const tClose = Date.now();
await page.close();
const raw = await page.video().path();
await ctx.close();
await browser.close();
// la vidéo brute ne commence qu'à la première image peinte : on se cale sur sa fin (fermeture de la page)
let info = '';
try { execFileSync(ffmpeg, ['-hide_banner', '-i', raw], { stdio: 'pipe' }); } catch (e) { info = String(e.stderr); }
const m = info.match(/Duration: (\d+):(\d+):([\d.]+)/);
const dur = m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
const start = Math.max(0, dur - (tClose - tStart) / 1000);
// seules les secondes à pleine vitesse ; VP9 à qualité constante élevée (les ronds fins restent nets)
execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-ss', start.toFixed(2), '-i', raw, '-t', String(total), '-an',
  '-c:v', 'libvpx-vp9', '-crf', '12', '-b:v', '0', '-deadline', 'good', '-cpu-used', '2', out]);
console.log(JSON.stringify({ out, rawSeconds: dur, start: +start.toFixed(2), appFps: +fps.toFixed(1), bytes: fs.statSync(out).size }));
