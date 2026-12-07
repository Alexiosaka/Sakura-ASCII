// Code Playwright (MCP) : captures 0° et 180° pour quelques graines ; préfixe dans globalThis.__P
async (page) => {
  const out = [];
  for (const seed of ['sakura', 'yoshino', 'hanami']) {
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:4173/?t=${Date.now()}#seed=${seed}`);
    await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 20000 });
    await page.evaluate(() => { __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden'); });
    await page.waitForTimeout(2500);
    for (const [az, name] of [[20, 'a0'], [200, 'a180']]) {
      await page.evaluate((az) => __sakura.setCamera(az, 75, __sakura.fitDistance), az);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `shots/etape3b/apres-${name === 'a0' ? '0' : '180'}-${seed}.png` });
    }
  }
  return 'ok';
}
