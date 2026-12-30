#!/usr/bin/env node
/**
 * 本機伺服器冒煙測試（PROG-2-12496）：`npm run dev:smoke`（先在另一個終端機跑 `npm run dev`）
 * 依序打 healthz、訪客登入、領一批 reward 種子，任一步失敗就 exit 1。位址可用 API_URL 改（預設 http://127.0.0.1:8787）。
 */
const base = (process.env.API_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');

async function call(path, init) {
    const res = await fetch(base + path, init);
    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: res.status, body };
}

function check(name, cond, detail) {
    if (!cond) {
        console.error(`✗ ${name}`, JSON.stringify(detail));
        process.exit(1);
    }
    console.log(`✓ ${name}`);
}

try {
    const health = await call('/healthz');
    check('healthz', health.status === 200 && health.body?.ok === true, health);

    const guest = await call('/api/v1/auth/guest', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ v: 1, reqId: `smoke-g-${Date.now()}`, deviceId: `dev-smoke-${Date.now()}`, platform: 'web', clientVersion: '0.0.0-dev' }),
    });
    const token = guest.body?.result?.accessToken ?? guest.body?.accessToken;
    check('訪客登入', guest.status === 200 && typeof token === 'string', guest);

    const seeds = await call('/api/v1/rng/seeds', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ v: 1, reqId: `smoke-s-${Date.now()}`, purpose: 'reward' }),
    });
    check('領一批 reward 種子（PlayerAuthority＋D1 都有接上）', seeds.status === 200 && seeds.body?.ok === true && Array.isArray(seeds.body?.result?.seeds), seeds);
    console.log(`本機伺服器可以對測：${base}`);
} catch (e) {
    console.error(`✗ 連不到 ${base}：${e instanceof Error ? e.message : e}（先跑 npm run dev）`);
    process.exit(1);
}
