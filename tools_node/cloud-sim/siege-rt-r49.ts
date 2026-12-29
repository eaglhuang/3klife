/* eslint-disable */
// siege-rt-r49.ts <存檔快照.json> <輸出目錄> <標籤>：存→讀→存→再讀。
// 三段：S1＝公開流程產出的快照（存）；S2＝讀 S1 後再存；S3＝讀 S2 後再存。
// 判定：圍城欄位（worldWars、worldCities 中玩家城、peekPlayerSieges 的 seasonsLeft）三段相同＝綠。
// 跑在 r49-wt-a（88c3175289，純 r45，不套丟城補丁）。
const fs = require('fs'), path = require('path');
const BASE = process.env.SIEGE_BASE || '/home/user/cloud-sim-work/r49-wt-a/assets/scripts';  // SIEGE_BASE：被測工作樹的 assets/scripts（預設維持原路徑）
const [IN, OUTDIR, TAG] = process.argv.slice(2);
const g: any = globalThis;
(async () => {
    const log = console.log; const warn = console.warn; const err = console.error;
    console.log = () => {}; console.warn = () => {}; console.error = () => {};
    const res: any = {};
    try {
        require(BASE + '/core/systems/PreviewUrl').setPreviewUrlSwitches(true); g.location = { search: '?worldTableOn=1&rivalGrowth=1' };
        const { GameSession } = require(BASE + '/core/managers/GameSession');
        const { createRivalWorld } = require(BASE + '/core/systems/RivalNations');
        const S1 = JSON.parse(fs.readFileSync(IN, 'utf8'));
        const pick = (snap: any, s: any) => {
            const ws = snap.worldSave ?? snap.worldWars ? snap : snap;
            const wars = JSON.stringify(snap.worldWars ?? snap.worldSave?.worldWars ?? null);
            const cities = snap.worldCities ?? snap.worldSave?.worldCities ?? null;
            const mine = cities ? Object.fromEntries(Object.entries(cities).filter(([, c]: any) => c.ownerId === 'player')) : null;
            return { worldWars: wars, playerCities: mine, sieges: s.peekPlayerSieges().map((x: any) => ({ cityId: x.cityId, seasonsLeft: x.seasonsLeft })) };
        };
        const step = async (snap: any) => {
            const s = new GameSession(1001);
            s.setAutoSave(false);
            await s.setRivals(createRivalWorld());
            await s.applySnapshot(snap);
            return s;
        };
        const sA = await step(S1);
        const out1 = sA.createSnapshot(new Date(0));
        res.v1 = pick(S1, sA);
        const sB = await step(JSON.parse(JSON.stringify(out1)));
        const out2 = sB.createSnapshot(new Date(0));
        res.v2 = pick(out2, sB);
        const sC = await step(JSON.parse(JSON.stringify(out2)));
        res.v3 = pick(sC.createSnapshot(new Date(0)), sC);
        const a = JSON.stringify(res.v1), b = JSON.stringify(res.v2), c = JSON.stringify(res.v3);
        res.verdict = a === b && b === c ? '綠' : '紅';
        res.note = '攻城勝負為直接記勝，未經戰場';
    } catch (e: any) { res.exc = String(e?.stack ?? e).slice(0, 400); }
    console.log = log; console.warn = warn; console.error = err;
    fs.mkdirSync(OUTDIR, { recursive: true });
    fs.writeFileSync(path.join(OUTDIR, TAG + '.rt.json'), JSON.stringify(res, null, 1));
    process.stdout.write(JSON.stringify({ tag: TAG, verdict: res.verdict ?? 'EXC', exc: res.exc ?? null, sieges1: res.v1?.sieges, sieges2: res.v2?.sieges, sieges3: res.v3?.sieges }) + '\n');
})();
