/* eslint-disable */
// r47-fixed-a3.ts <固定樣本.json> <輸出.json>（由 r47-acceptance.sh 複製到 tests/r47/zzFixedA3.ts 執行）
// 固定樣本＝samples/r45-fixed/siege-seed1001-left1.json（r45 產，玩家城圍城剩 1 季；SHA 6c24b58c…）。
// 依 tests/SiegeCityFall.test.ts「甲 舊存檔（只剩最後 1 季）」（r47 SHA 2a80dda0，行 153–159）：
//   ① 讀入後：城仍為 player、倒數 1、有應戰入口（pendingLordDefense().cityId＝該城）。
//   ② 不應戰：換一季後城才丟（owner 由 player 變非 player），丟城清單 peekCitiesLost()[0] 即該城。
//   ③ 讀入後先應戰守住（recordBattle 勝、lordWar＝應戰入口的戰事），換季後城仍為 player。
// 公開方法：applySnapshot、peekPlayerSieges、pendingLordDefense（GameSession.ts 行 7450）、recordBattle（行 13690）、advanceSeason、peekCitiesLost。
// 每項各用一局新的 GameSession（同一份快照），互不影響。
const fs = require('fs'), path = require('path');
const [IN, OUTF] = process.argv.slice(2);
const g: any = globalThis;
(async () => {
    const log = console.log, warn = console.warn, err = console.error;
    console.log = () => {}; console.warn = () => {}; console.error = () => {};
    const res: any = {};
    try {
        const BASE = path.join(process.cwd(), 'assets/scripts');
        // 與測試 withUrl(null)（公開版、不帶網址）相同
        const PU = require(BASE + '/core/systems/PreviewUrl');
        const CSO = require(BASE + '/core/world/CityStartOwners');
        const V66 = require(BASE + '/core/systems/V66Switches');
        const publicMode = () => { g.location = { search: '' }; PU.setPreviewUrlSwitches(false); CSO.setWorldTableOnForTest(true); V66.setV66Switch('siegeCityFall', null); };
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

        // ① 讀入後：player、倒數 1、有應戰入口
        const s1 = await fresh();
        const st = sieges(s1);
        // 圍城城＝快照裡玩家城的未結算戰事（與 pendingLordDefense 同源）；沒有則退回倒數清單第一筆
        const city = (snap.worldWars ?? []).find((w: any) => w.defenderId === 'player' && w.outcome === undefined)?.cityId ?? st[0]?.cityId ?? null; res.city = city;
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
    } catch (e: any) { res.exc = String(e?.stack ?? e).slice(0, 400); }
    console.log = log; console.warn = warn; console.error = err;
    fs.writeFileSync(OUTF, JSON.stringify(res, null, 1));
    process.stdout.write(JSON.stringify({ a1: res.a1 ?? '未跑', a2: res.a2 ?? '未跑', a3: res.a3 ?? '未跑', city: res.city ?? null, exc: res.exc ?? null, exc3: res.exc3 ?? null }) + '\n'); process.exit(0);
})();
