// 固定路線量測：node tour.js <輸出目錄> ['?resourceV2=1&resourceStats=1']（亂數種子固定；先開本機伺服器 8765）
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const [, , out = 'out', query = ''] = process.argv;
const BOOT = [[195,284,40],[195,759,25],[195,797,25],[195,797,30],[195,706,40],[272,779,40],[195,373,50],[195,708,25],[195,450,15]];
const ROUND = [['menu_generals',120,813],['roster',34,772],['detail',195,155],['info',356,180],['gear',195,807],['detail_close',352,38],['roster_close',344,30],
  ['menu_shop',350,813],['shop',115,772],['shop_close',338,31],['menu_more',363,70],['dojo',107,578],['dojo_close',65,808]];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await context.route('**/*', (r) => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await context.addInitScript({ path: path.join(__dirname, 'seed.js') });
  await context.addInitScript({ path: path.join(__dirname, 'hook.js') });
  const page = await context.newPage(); const logs = [];
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || t.includes('資源QA')) logs.push(t.slice(0, 600)); });
  await page.goto('http://127.0.0.1:8765/' + query, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(75000);
  for (const [x, y, w] of BOOT) { await page.mouse.click(x, y); await page.waitForTimeout(w * 1000); }
  const stats = () => page.evaluate(() => window.__tex.stats());
  const rows = [];
  for (let round = 1; round <= 1; round++) {
    for (const [name, x, y] of ROUND) {
      let prev = await stats(); const t0 = Date.now(); let last = t0;
      await page.mouse.click(x, y);
      // 停穩＝貼圖數、總量、draw call 連續 6 秒沒變；換頁時間＝點下到最後一次變化
      while (Date.now() - t0 < 90000) {
        await page.waitForTimeout(250); const s = await stats();
        if (s.count !== prev.count || s.totalMB !== prev.totalMB || Math.abs(s.draws - prev.draws) > 3) last = Date.now();
        prev = s; if (Date.now() - last > 6000 && Date.now() - t0 > 10000) break;
      }
      const row = { round, name, ...prev, ms: last - t0 }; rows.push(row);
      fs.appendFileSync(path.join(out, 'rows.jsonl'), JSON.stringify(row) + '\n');
      if (round !== 2) await page.screenshot({ path: path.join(out, `r${round}_${name}.png`), timeout: 120000 });
    }
  }
  fs.writeFileSync(path.join(out, 'hosts.json'), JSON.stringify(await page.evaluate(async () => {
    const cc = await System.import('cc'); const all = []; cc.director.getScene().walk((n) => all.push(n));
    const lobby = all.find((n) => n.children.filter((c) => c.name.endsWith('Host')).length > 5);
    const users = new Map(); const per = [];
    for (const host of lobby.children) {
      const set = new Map();
      host.walk((n) => { for (const c of n.components) { const t = (c.spriteFrame && c.spriteFrame.texture) || (c.ttfSpriteFrame && c.ttfSpriteFrame.texture) || null; if (t && t.width) set.set(t, t.width * t.height * 4); } });
      for (const t of set.keys()) users.set(t, (users.get(t) || 0) + 1);
      per.push([host.name, host.activeInHierarchy, set]);
    }
    return per.map(([name, shown, set]) => { let all = 0, own = 0; for (const [t, b] of set) { all += b; if (users.get(t) === 1) own += b; } return { name, shown, textures: set.size, MB: +(all / 1048576).toFixed(1), ownMB: +(own / 1048576).toFixed(1) }; }).sort((a, b) => b.ownMB - a.ownMB);
  })));
  fs.writeFileSync(path.join(out, 'logs.json'), JSON.stringify(logs.slice(-40), null, 1));
  fs.writeFileSync(path.join(out, 'list.json'), JSON.stringify(await page.evaluate(() => window.__tex.list())));
  await browser.close(); console.log('DONE');
})();
