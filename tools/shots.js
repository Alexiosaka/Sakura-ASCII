// Code Playwright (exécuté via le MCP) : captures de silhouette sous 4 angles + plongée.
async (page) => {
  const out = [];
  for (const seed of ['sakura', 'yoshino', 'hanami']) {
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:4173/?t=${Date.now()}#seed=${seed}`);
    await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 20000 });
    await page.evaluate(() => { __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden'); });
    await page.waitForTimeout(2500);
    const shots = [[20, 75, 0, 'a0'], [110, 75, 0, 'a90'], [200, 75, 0, 'a180'], [290, 75, 0, 'a270'], [60, 40, 1.15, 'top']];
    for (const [az, pol, d, name] of shots) {
      await page.evaluate(([az, pol, d]) => { const f = __sakura.fitDistance; __sakura.setCamera(az, pol, d ? f * d : f); }, [az, pol, d]);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/sil-${seed}-${name}.png` });
    }
    out.push(await page.evaluate(() => __sakura.stats));
  }
  return out;
}
