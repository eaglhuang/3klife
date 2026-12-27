// 長駐瀏覽器，吃本機指令：POST 一段 async JS（變數 page、cdp 可用）
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false, serviceWorkers: 'block' });
  const blocked = [], logs = [], urls = [];
  await context.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === '127.0.0.1') return route.continue(); blocked.push(u.host); return route.abort(); });
  await context.addInitScript({ path: path.join(__dirname, 'seed.js') });
  await context.addInitScript({ path: path.join(__dirname, 'hook.js') });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message.slice(0, 300)));
  page.on('requestfinished', (r) => urls.push(r.url()));
  http.createServer((req, res) => { let body = ''; req.on('data', (d) => body += d); req.on('end', async () => {
    try { const fn = new Function('page', 'blocked', 'logs', 'urls', `return (async () => { ${body} })()`); res.end(JSON.stringify(await fn(page, blocked, logs, urls)) || 'ok'); }
    catch (e) { res.end('ERR ' + e.message); } }); }).listen(8766, '127.0.0.1');
  await page.goto('http://127.0.0.1:8765/' + (process.env.Q || ''), { waitUntil: 'domcontentloaded' });
})();
