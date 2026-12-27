// 戰場量測：直進戰場（?qaBattle=1，版本 v64 公開版可用）→開場／放戰法／結算，「再來一場」共三輪
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  fs.mkdirSync('battle', { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await context.route('**/*', (r) => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await context.addInitScript({ path: path.join(__dirname, 'seed.js') });
  await context.addInitScript({ path: path.join(__dirname, 'hook.js') });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8765/?qaBattle=1&qaPlayer=zhang-fei&qaUltimate=ult-zhang-fei-1', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(90000);
  const stats = () => page.evaluate(() => window.__tex.stats());
  const rows = [];
  let samples = [];
  const watch = async (ms) => { const t = Date.now(); while (Date.now() - t < ms) { samples.push(await stats()); await page.waitForTimeout(300); } };
  const mark = async (round, name) => {
    const s = await stats(); const all = samples.concat(s);
    const atlas = await page.evaluate(() => { try { const l = window.__tex.list(); return [l.filter((x) => x.src === '動態圖集').length, l.filter((x) => x.src === '動態圖集').reduce((a, x) => a + x.MB, 0)]; } catch (e) { return String(e); } });
    const row = { atlas, round, name, totalMB: s.totalMB, peakMB: s.peakMB, count: s.count, draws: s.draws, maxDraws: Math.max(...all.map((x) => x.draws)) };
    rows.push(row); console.log(JSON.stringify(row)); samples = [];
    await page.screenshot({ path: `battle/r${round}_${name}.png`, timeout: 120000 });
    fs.writeFileSync(`battle/r${round}_${name}_list.json`, JSON.stringify(await page.evaluate(() => window.__tex.list())));
  };
  for (let round = 1; round <= 3; round++) {
    await watch(3000); await mark(round, 'open');
    if (round === 1) { await page.mouse.click(125, 806); await watch(2500); await mark(round, 'ult_start'); await watch(12000); await mark(round, 'ult_after'); }
    await page.mouse.click(242, 27); await page.waitForTimeout(1000); await page.mouse.click(296, 27);
    await watch(120000); await mark(round, 'result');
    await page.mouse.click(104, 787); await page.waitForTimeout(60000);
  }
  await mark(4, 'after');
  await browser.close();
})();
