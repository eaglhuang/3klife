// 啟動到標題／大廳的請求數與大小。node boot-net.js [4g]
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const slow = process.argv[2] === '4g'; const only = process.argv[3] === 'only'; const tag = (slow ? '4g' : 'lan') + (only ? '-only' : '');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await context.addInitScript({ path: path.join(__dirname, 'seed.js') });
  if (only) { // 模擬只抓 zh-TW：其他三語分檔直接由本機回（不經節流），等於不花網路時間
    const skip = new Set(JSON.parse(fs.readFileSync('skip-urls.json')));
    await context.route((u) => skip.has(u.pathname), (r) => r.fulfill({ path: path.join(__dirname, '../play', new URL(r.request().url()).pathname), contentType: 'application/json' }));
  }
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  // 4G 節流：下行 9 Mbps、上行 1.5 Mbps、往返 170ms（DevTools「Fast 4G」級距）
  if (slow) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 });
  const reqs = new Map(); const t0 = Date.now(); let last = Date.now();
  cdp.on('Network.requestWillBeSent', (e) => { reqs.set(e.requestId, { url: e.request.url, start: Date.now() - t0 }); last = Date.now(); });
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.end = Date.now() - t0; r.bytes = e.encodedDataLength; } last = Date.now(); });
  await page.goto('http://127.0.0.1:8765/', { waitUntil: 'domcontentloaded', timeout: 180000 });
  while (Date.now() - t0 < 240000 && !(Date.now() - last > 15000 && Date.now() - t0 > 40000)) await page.waitForTimeout(1000);
  const list = [...reqs.values()];
  fs.writeFileSync(`boot-net-${tag}.json`, JSON.stringify(list));
  await page.screenshot({ path: `boot-net-${tag}.png`, timeout: 120000 });
  await browser.close(); console.log('DONE', list.length);
})();
