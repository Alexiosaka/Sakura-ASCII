// Capture de l'onglet réel avec son icône : Edge en mode visible (une fenêtre s'ouvre quelques secondes),
// capture d'écran Windows (PowerShell) recadrée sur la barre d'onglets.  node tools/tab-icon-shot.mjs [sortie.png]
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';

import path from 'node:path';
import { pathToFileURL } from 'node:url';

const out = path.resolve(process.argv[2] || 'shots/session4/apres/15-onglet-icone.png');
const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--window-position=40,40', '--window-size=1100,700'] });
const ctx = await browser.newContext({ viewport: null });
const page = await ctx.newPage();
await page.goto(pathToFileURL(path.resolve('sakura-ascii.html')).href + '#seed=sakura');
await page.bringToFront();
await page.waitForTimeout(2500);
// contrôle : chaque icône se décode bien dans la page
const icons = await page.evaluate(async () => Promise.all([...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(async (l) => {
  const img = new Image(); img.src = l.href;
  try { await img.decode(); return { rel: l.rel, sizes: l.getAttribute('sizes'), w: img.naturalWidth, h: img.naturalHeight }; } catch { return { rel: l.rel, error: true }; }
})));
const dpr = await page.evaluate(() => window.devicePixelRatio);
const cdp = await ctx.newCDPSession(page);
const { windowId } = await cdp.send('Browser.getWindowForTarget');
const { bounds } = await cdp.send('Browser.getWindowBounds', { windowId });
const ps = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing;
$b=[System.Windows.Forms.SystemInformation]::VirtualScreen;
$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height;
$g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Left,$b.Top,0,0,$bmp.Size);
$x=[int](${bounds.left}*${dpr})-$b.Left; $y=[int](${bounds.top}*${dpr})-$b.Top;
$r=New-Object System.Drawing.Rectangle $x,$y,[int](520*${dpr}),[int](60*${dpr});
$bmp.Clone($r,$bmp.PixelFormat).Save('${out.replace(/\\/g, '\\\\')}');`;
execFileSync('powershell', ['-NoProfile', '-Command', ps]);
await browser.close();
console.log(JSON.stringify({ out, icons, dpr, bounds }));
