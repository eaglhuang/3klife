/* eslint-disable */
// r47-fixed-a3.ts <固定樣本.json> <輸出.json> [--siege-flag=on|off]（由 r47-acceptance.sh 複製到 tests/r47/zzFixedA3.ts 執行）
// 固定樣本＝samples/r45-fixed/siege-seed1001-left1.json（r45 SHA 88c3175289 重產，玩家城圍城剩 1 季）。
// --siege-flag（預設 on，與 r47 行為一致）：
//   on  ＝ 網址 ?siegeCityFall=1（setPreviewUrlSwitches(true)）。判 ①②③，同 r47 a3 原判準（不改）：
//         ① 讀入後：城仍為 player、倒數 1、有應戰入口（pendingLordDefense().cityId＝該城）。
//         ② 不應戰：換一季後城才丟（owner 由 player 變非 player），丟城清單 peekCitiesLost()[0] 即該城。
//         ③ 讀入後先應戰守住（recordBattle 勝、lordWar＝應戰入口的戰事），換季後城仍為 player。
//   off ＝ 不帶網址（r49 預設關）。判 (i)：同一局 advanceSeason 一季後，城仍為 player 且丟城清單不含該城（綠＝不丟城）。輸出欄位 i1。
// 開關出處（r49 f233a381）：預設 assets/scripts/core/systems/V66Switches.ts:23（siegeCityFall: false）；
//   網址解析 V66Switches.ts:35-41 v66On（?siegeCityFall=1 開、=0 關）；網址僅預覽版生效 PreviewUrl.ts:11-14；
//   丟城總閘 PlayerSiegeLoss.ts:21-22 siegeCityFallOn（siegeCityFall 或 ?rivalGrowth=1 任一開；rivalGrowth 預設關）。
// 公開方法：applySnapshot、peekPlayerSieges、pendingLordDefense（GameSession.ts 行 7450）、recordBattle（行 13690）、advanceSeason、peekCitiesLost。
// 每項各用一局新的 GameSession（同一份快照），互不影響。
const fs = require('fs'), path = require('path');
const argv = process.argv.slice(2);
const flagArg = (argv.find((a: string) => a.startsWith('--siege-flag=')) ?? '--siege-flag=on').split('=')[1];
if (flagArg !== 'on' && flagArg !== 'off') { console.error('--siege-flag 只能 on|off'); process.exit(2); }
const [IN, OUTF] = argv.filter((a: string) => !a.startsWith('--'));
const SIEGE_ON = flagArg === 'on';
const g: any = globalThis;
(async () => {
    const log = console.log, warn = console.warn, err = console.error;
    console.log = () => {}; console.warn = () => {}; console.error = () => {};
    const res: any = {};
    try {
        const BASE = path.join(process.cwd(), 'assets/scripts');
        // on：網址 ?siegeCityFall=1 生效（預覽網址開）；off：不帶網址（預覽網址關，走預設）
        const PU = require(BASE + '/core/systems/PreviewUrl');
        const CSO = require(BASE + '/core/world/CityStartOwners');
        const V66 = require(BASE + '/core/systems/V66Switches');
        const publicMode = () => { g.location = { search: SIEGE_ON ? '?siegeCityFall=1' : '' }; PU.setPreviewUrlSwitches(SIEGE_ON); CSO.setWorldTableOnForTest(true); V66.setV66Switch('siegeCityFall', null); };
        const { GameSession } = require(BASE + '/core/managers/GameSession');
        const { createRivalWorld } = require(BASE + '/core/systems/RivalNations');
        const snap = JSON.parse(fs.readFileSync(IN, 'utf8'));
        const fresh = async (): Promise<any> => {
            publicMode();
            const s = new GameSession(1001);
            s.setAutoSave(false);
            await s.setRivals(createRivalWorld());
            await s.applySnapshot(snap);
            return s;
        };
        const sieges = (s: any) => s.peekPlayerSieges().map((x: any) => ({ cityId: x.cityId, seasonsLeft: x.seasonsLeft }));
        const ownerOf = (s: any, cityId: string) => (s._worldSave?.worldCities ?? {})[cityId]?.ownerId ?? null;
        const snapCity = (snap.worldWars ?? []).find((w: any) => w.defenderId === 'player' && w.outcome === undefined)?.cityId ?? null;

        if (!SIEGE_ON) {
            // (i) 預設關：同一局推進一季，城仍在（不丟城）
            const so = await fresh();
            const city = snapCity; res.city = city;
            const startOwner = city ? ownerOf(so, city) : null;
            await so.advanceSeason();
            const ownAfter = city ? ownerOf(so, city) : null;
            const lost = so.peekCitiesLost().map((x: any) => x.cityId);
            res.i = { city, startOwner, ownAfter, lost };
            res.i1 = (city && startOwner === 'player' && ownAfter === 'player' && !lost.includes(city)) ? '綠' : '紅';
        } else {
        // ① 讀入後：player、倒數 1、有應戰入口
        const s1 = await fresh();
        const st = sieges(s1);
        // 圍城城＝快照裡玩家城的未結算戰事（與 pendingLordDefense 同源）；沒有則退回倒數清單第一筆
        const city = snapCity ?? st[0]?.cityId ?? null; res.city = city;
        const pend1 = s1.pendingLordDefense();
        const cd1 = st.find((x: any) => x.cityId === city);
        res.start = { sieges: st, owner: city ? ownerOf(s1, city) : null, pendingCity: pend1?.cityId ?? null };
        res.a1 = (city && cd1?.seasonsLeft === 1 && res.start.owner === 'player' && pend1?.cityId === city) ? '綠' : '紅';

        // ② 不應戰：換一季後城才丟，丟城清單有值
        const s2 = await fresh();
        await s2.advanceSeason();
        const own2 = city ? ownerOf(s2, city) : null;
        const lost2 = s2.peekCitiesLost()[0]?.cityId ?? null;
        res.adv2 = { owner: own2, lost: lost2 };
        res.a2 = (city && own2 && own2 !== 'player' && lost2 === city) ? '綠' : '紅';

        // ③ 讀入後先應戰守住，換季後城仍在
        try {
            const s3 = await fresh();
            const pend3 = s3.pendingLordDefense();
            if (!pend3) throw new Error('無應戰入口');
            const r = await s3.recordBattle([], 'player-win', { lordWar: { warId: pend3.warId, enemyLossRatio: 0.5, foodLossRatio: 0, foodLossMax: 0 } });
            res.defend = { lordDefense: r?.lordDefense ?? null, pendingAfter: s3.pendingLordDefense()?.cityId ?? null };
            await s3.advanceSeason();
            const own3 = city ? ownerOf(s3, city) : null;
            res.adv3 = { owner: own3 };
            res.a3 = (city && pend3.cityId === city && own3 === 'player') ? '綠' : '紅';
        } catch (e: any) { res.a3 = '紅'; res.exc3 = String(e?.stack ?? e).slice(0, 400); }
        }
    } catch (e: any) { res.exc = String(e?.stack ?? e).slice(0, 400); }
    console.log = log; console.warn = warn; console.error = err;
    fs.writeFileSync(OUTF, JSON.stringify(res, null, 1));
    process.stdout.write(JSON.stringify({ flag: flagArg, i1: res.i1 ?? '未跑', a1: res.a1 ?? '未跑', a2: res.a2 ?? '未跑', a3: res.a3 ?? '未跑', city: res.city ?? null, exc: res.exc ?? null, exc3: res.exc3 ?? null }) + '\n'); process.exit(0);
})();
