/* eslint-disable */
// cityTribute 開關驗證：從十年樣本開局（lite-writer 2026-12-29 改寫；舊版從空白新局，府庫為 null、官職與上繳皆 0）。
// 用法：複製到工作樹 tests/zzOnOff.ts 後執行（路徑假設同 swap.ts：../assets/...）；
//       node ... onoff.ts <輸出檔>   （或由 harness 呼叫 run(outF)）
//       樣本路徑預設 ./samples/131458dc39/Y10S1.json（相對本檔）；可用環境變數 ONOFF_SAMPLE 覆寫。
//
// 起點：Y10S1.json（格式 {name, note, meta, store:[[k,v]...], ls:[[k,v]...]}，讀入方式同 swap.ts）。
// 流程（同一進程、同一存檔身分延續，存檔寫回攔截的 store）：
//   P1：cityTribute=false → load 樣本 → 節點 P1-load → 存（不推進）
//   P2：cityTribute=true  → load → 節點 P2-load → autoAppointOfficersRealm()（記格數）→ save → 節點 P2-appoint
//        → 每季 advanceSeason + settleSeasonPayroll(payroll) ×2（各存檔 → 節點 P2-adv1／P2-adv2）
//        settleSeasonPayroll 位置：同大廳 LobbyScene.ts:10215（advanceSeason）接 :10234-10235（settleSeasonPayroll）；
//        季內防重：GameSession.ts:12577 lastSettledSeason===season 即回 null，腳本第二次呼叫須為 null
//   P3：cityTribute=false → load → 節點 P3-load → advanceSeason ×2（各存檔 → 節點 P3-adv1／P3-adv2）
//
// 欄位與方法來源（grep 確認，路徑相對 r43-wt/assets/scripts/core/）：
//   開關：systems/V66Switches.ts setV66Switch（:25）、v66On（:31）；旗標 cityTributeFlagged（systems/CityTribute.ts:79）
//   府庫金：GameSession.treasuryGold getter（managers/GameSession.ts:11993；null＝府庫尚未建立）
//   錢包金（headless 多為 0，只記錄）：GameSession.hallMissionStock().gold（:9840）
//   糧：GameSession.military.food（:7871 public get military）；hallMissionStock().grain 同值，僅備援記錄
//   玩家城數：GameSession.officerPostCities()（:12425；內部即 _playerCityList，該方法 private，故改用此公開方法）
//     交叉核對：存檔 player.save.worldCities 中 ownerId==='player'（PLAYER_LORD_ID＝'player'，world/WorldEventContract.ts:12）
//   官職格（已任命）：GameSession.officerAppointments getter（:12454），回傳 城→職→武將 id
//     官職開放格（officerPostsViewOf(cityId)，:12510）旗標關時回 null，本腳本不用。
//   官階：GameSession.officerState（:8133）
//   上繳快照（只在記憶體、不存檔）：GameSession.cityTributeSnapshot（:12249）→ {season, outlook, line:{gold, food}}
//   上繳入帳：GameSession.advanceSeason（:11322）→ 內部約 12594–12606 行：cityTributeLineOf 算出後加進糧、寫快照；同季由 lastSettledSeason 守一次
//   季數：GameSession.gameTime.totalSeasonsElapsed（存檔 gameTime 欄位同名）
//   cityDev：存檔頂層字串 player.save.cityDev（services/PlayerSaveService.ts:354、:1095）；樣本起點無此欄，開著後才寫入
//
// 判定（任一紅即整體紅）見 verdict；「空燈」採嚴格解讀：金、官職、上繳三項任一項全程 0／null 即紅。
import { writeFileSync, readFileSync } from 'fs';
import { createHash } from 'crypto';
import { join } from 'path';
import type { SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';

const NOW = Date.UTC(2026, 11, 28);
const SAMPLE = process.env.ONOFF_SAMPLE || join(__dirname, 'samples', '131458dc39', 'Y10S1.json');
const sha1 = (s: string | null) => (s === null ? null : createHash('sha1').update(s).digest('hex').slice(0, 16));
const cellKey = (c: { city: string; post: string }) => `${c.city}/${c.post}`;
const cellStr = (c: { city: string; post: string; gid: string }) => `${c.city}/${c.post}=${c.gid}`;

export async function run(outF: string): Promise<void> {
    let a = 20261228; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const dump = JSON.parse(readFileSync(SAMPLE, 'utf8'));
    const { MemoryStorageAdapter } = require('../assets/scripts/core/storage/MemoryStorageAdapter');
    const store = new Map<string, any>(dump.store);
    const P = MemoryStorageAdapter.prototype as any;
    P.get = async function (k: string) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : null; };
    P.set = async function (k: string, v: unknown) { store.set(k, JSON.parse(JSON.stringify(v))); };
    P.delete = async function (k: string) { store.delete(k); };
    P.setIfMatches = async function (k: string, ok: any, entries: [string, unknown][]) { if (!ok(store.has(k) ? store.get(k) : null)) return false; for (const [x, y] of entries) await this.set(x, y); return true; };
    const ls = require('cc').sys.localStorage;
    for (const [k, v] of dump.ls) ls.setItem(k, v);
    const errors: string[] = [];
    console.log = () => {}; console.info = () => {}; console.debug = () => {}; console.warn = () => {};
    console.error = (...x: any[]) => { errors.push(`${x[0]} ${x[1]?.message ?? x[1] ?? ''}`.slice(0, 160)); };
    const data = (n: string): any => JSON.parse(readFileSync(join(__dirname, '../assets/resources', n + '.json'), 'utf8'));

    const { setV66Switch, v66On } = require('../assets/scripts/core/systems/V66Switches');
    const { cityTributeFlagged } = require('../assets/scripts/core/systems/CityTribute');
    const { saveExtraFieldsOf } = require('../assets/scripts/core/storage/SaveExtraFields');
    const { services } = require('../assets/scripts/core/managers/ServiceLoader');
    services().initialize();
    const s = services() as any;
    s.resource.loadJson = async (p: string) => data(p);
    await s.loadRewardConfig?.();
    const session = s.session;
    session.setRosterStore(s.rosterStore); session.setAutoSave(true); session.setGeneralTemplates(data('data/generals')); session.configureFamily(data('data/family-config'));
    const flush = () => new Promise((r) => setTimeout(r, 60));

    const cellsOf = (ap: any): { city: string; post: string; gid: string }[] => {
        const out: { city: string; post: string; gid: string }[] = [];
        for (const city of Object.keys(ap ?? {}).sort()) for (const post of Object.keys(ap[city]).sort()) {
            const gid = ap[city][post];
            if (gid) out.push({ city, post, gid });
        }
        return out;
    };

    const nodes: any[] = [];
    const snap = (phase: string) => {
        const saved = store.get('player.save') ?? null;
        const cd = saved && typeof saved.cityDev === 'string' ? saved.cityDev : null;
        const stock = session.hallMissionStock?.() ?? { gold: 0, grain: 0 };
        const cities: string[] = (session.officerPostCities?.() ?? []).map((c: any) => c.cityId);
        const savedOwned = Object.values(saved?.worldCities ?? {}).filter((c: any) => c?.ownerId === 'player').length;
        const t = session.cityTributeSnapshot ?? null;
        const cells = cellsOf(session.officerAppointments);
        // 存檔裡的任命：磁碟格式 cityExtra[城].o（職位代碼）→ saveExtraFieldsOf 還原為 appointments（SaveExtraFields.ts:291、:179–189；寫出 :213–222）
        // 寫入 GameSession.ts:8458-8463 saveExtraForSnapshot；讀入 :15040 appointmentsOfCityExtra
        const savedAp: Record<string, Record<string, string>> = {};
        const parsedExtra = saved ? (saveExtraFieldsOf(saved).cityExtra ?? {}) : {};
        for (const [c, r] of Object.entries(parsedExtra)) savedAp[c] = (r as any)?.appointments ?? {};
        const savedCells = cellsOf(savedAp);
        nodes.push({
            savedCells,
            phase,
            cityTributeOn: cityTributeFlagged() === true,
            v66: v66On('cityTribute'),
            t: `Y${session.gameTime.currentYear}S${session.gameTime.currentSeason}`,
            elapsed: session.gameTime.totalSeasonsElapsed ?? null,
            treasuryGold: session.treasuryGold ?? null,
            walletGold: stock.gold ?? 0,
            food: session.military?.food ?? null,
            cityCount: cities.length,
            cityIds: cities,
            savedOwnedCityCount: savedOwned,
            officeCount: cells.length,
            officeCells: cells,
            officerTier: session.officerState?.currentTier ?? null,
            tributeSnapshot: t ? { season: t.season, gold: t.line?.gold ?? 0, food: t.line?.food ?? 0 } : null,
            cityDev: { present: cd !== null, hash: sha1(cd), len: cd ? cd.length : 0 },
        });
    };
    const save = async () => { await session.save(); await flush(); };
    const load = async () => { if (!await session.load()) throw new Error('load() 回傳失敗'); await flush(); };

    const thrown: string[] = [];
    const fatal: string[] = [];
    const notes: string[] = [];
    const payrollCfg = data('data/season-payroll.provisional') as SeasonPayrollConfig;
    let appointed = 0;         // P2 自動任命新增格數
    let secondSettleNull: boolean | null = null; // 同一季第二次 settleSeasonPayroll 應回 null
    try {
        // P1：關著、讀入樣本、存檔（不推進）
        setV66Switch('cityTribute', false);
        await load(); snap('P1-load');
        await save();

        // P2：開著、讀入、自動任命（推進季之前）、存檔，再推進 2 季（每季 advance 後 settle）
        setV66Switch('cityTribute', true);
        await load(); snap('P2-load');
        appointed = session.autoAppointOfficersRealm();
        await flush(); await save(); snap('P2-appoint');
        for (let i = 1; i <= 2; i++) {
            try {
                await session.advanceSeason(NOW);
                // 季末第 ③ 步（同大廳 LobbyScene.ts:10234-10235）：advance 之後呼叫 settleSeasonPayroll 才會入上繳
                const rep = await session.settleSeasonPayroll(payrollCfg);
                if (i === 1 && rep === null) notes.push('P2-adv1 settleSeasonPayroll 回 null（可能已結算過）');
                // 同一季第二次呼叫必須回 null（GameSession.ts:12577 lastSettledSeason 守門）
                const again = await session.settleSeasonPayroll(payrollCfg);
                secondSettleNull = (secondSettleNull ?? true) && again === null;
            } catch (e: any) { thrown.push(`P2-adv${i}: ${String(e?.message ?? e).slice(0, 120)}`); }
            await flush(); await save(); snap(`P2-adv${i}`);
        }

        // P3：關掉、讀入、推進 2 季（每季 advance 後 settle；旗標關，不應寫上繳快照）、各存檔
        setV66Switch('cityTribute', false);
        await load(); snap('P3-load');
        for (let i = 1; i <= 2; i++) {
            try {
                await session.advanceSeason(NOW);
                await session.settleSeasonPayroll(payrollCfg);
            } catch (e: any) { thrown.push(`P3-adv${i}: ${String(e?.message ?? e).slice(0, 120)}`); }
            await flush(); await save(); snap(`P3-adv${i}`);
        }
    } catch (e: any) {
        fatal.push(String(e?.message ?? e).slice(0, 160));
    }

    // 判定
    const red: string[] = [];
    const by = (p: string) => nodes.find((n) => n.phase === p);
    const p1 = by('P1-load'), p2l = by('P2-load'), p2a = by('P2-appoint'), p2a1 = by('P2-adv1'), p2e = by('P2-adv2'), p3l = by('P3-load');

    if (fatal.length) red.push('流程中斷：' + fatal.join('；'));
    if (thrown.length) red.push('換季丟錯：' + thrown.join('；'));
    if (secondSettleNull === false) red.push('同一季第二次 settleSeasonPayroll 非 null（會重複上繳／發薪）');

    // 前提：起點府庫金 > 0、玩家城數 ≥ 2、P2 任命格數 > 0、P2 推進後上繳快照非 null
    const pre: string[] = [];
    if (!p1 || p1.treasuryGold === null || !(p1.treasuryGold > 0)) pre.push(`府庫金=${p1?.treasuryGold ?? '無節點'}`);
    if (!p1 || p1.cityCount < 2) pre.push(`玩家城數=${p1?.cityCount ?? '無節點'}`);
    if (!(appointed > 0)) pre.push(`P2 任命格數=${appointed}`);
    if (!p2a1?.tributeSnapshot || !p2e?.tributeSnapshot) pre.push(`P2 推進後上繳快照為 null（adv1=${p2a1?.tributeSnapshot ? '有' : 'null'}，adv2=${p2e?.tributeSnapshot ? '有' : 'null'}）`);
    if (pre.length) red.push('前提不成立：' + pre.join('；'));

    // 空燈防呆：金、官職、上繳任一項全程 0 或 null 即紅
    if (nodes.length && nodes.every((n) => !n.treasuryGold)) red.push('空燈：府庫金全程 0 或 null');
    if (nodes.length && nodes.every((n) => !n.officeCount)) red.push('空燈：官職格全程 0');
    if (nodes.length && nodes.every((n) => !n.tributeSnapshot || (!n.tributeSnapshot.gold && !n.tributeSnapshot.food))) red.push('空燈：上繳快照全程 0 或 null');

    // 關→開不補發：P2 讀入時金／糧、上繳快照須與 P1 讀入時相同
    if (p1 && p2l) {
        if (p1.treasuryGold !== p2l.treasuryGold) red.push(`關→開補發：P1 讀入金 ${p1.treasuryGold} ≠ P2 讀入金 ${p2l.treasuryGold}`);
        if (p1.food !== p2l.food) red.push(`關→開補發：P1 讀入糧 ${p1.food} ≠ P2 讀入糧 ${p2l.food}`);
        if (JSON.stringify(p1.tributeSnapshot) !== JSON.stringify(p2l.tributeSnapshot)) red.push('關→開補發：P2 讀入後未推進前的上繳快照與 P1 不同');
    }

    // 開→關不扣回：P2 結束的金／糧 = P3 讀入時
    if (p2e && p3l) {
        if (p2e.treasuryGold !== p3l.treasuryGold) red.push(`開→關扣回：P2 結束金 ${p2e.treasuryGold} ≠ P3 讀入金 ${p3l.treasuryGold}`);
        if (p2e.food !== p3l.food) red.push(`開→關扣回：P2 結束糧 ${p2e.food} ≠ P3 讀入糧 ${p3l.food}`);
    }

    // 同一季不領兩次：每次推進必前進 1 季；上繳快照季號只能在開著時出現、且不得重複
    const advIdx = nodes.map((n, i) => ({ n, i })).filter(({ n }) => /-adv\d$/.test(n.phase));
    const grants: { phase: string; season: any }[] = [];
    for (const { n, i } of advIdx) {
        const prev = nodes[i - 1];
        if (prev && n.elapsed !== null && prev.elapsed !== null && n.elapsed - prev.elapsed !== 1) red.push(`${n.phase} 換季未前進一季（elapsed ${prev.elapsed}→${n.elapsed}）`);
        const ns = n.tributeSnapshot?.season ?? null;
        const ps = prev?.tributeSnapshot?.season ?? null;
        if (ns !== null && ns !== ps) grants.push({ phase: n.phase, season: ns });
        if (!n.cityTributeOn && ns !== ps) red.push(`${n.phase} 關著推進仍入帳上繳（快照季 ${ps}→${ns}）`);
        if (n.cityTributeOn && ns === null) notes.push(`${n.phase} 開著推進後無上繳快照`);
    }
    const seasonCount = new Map<any, number>();
    for (const g of grants) seasonCount.set(g.season, (seasonCount.get(g.season) ?? 0) + 1);
    for (const [season, c] of seasonCount) if (c > 1) red.push(`同一季上繳入帳 ${c} 次（季 ${season}）`);

    // 官職不掉：基準為 P2-appoint 的「存檔裡任命」格（savedCells）。之後每個節點的存檔任命都必須包含基準的每一格（子集）；
    // 缺格即紅；換人、新增只列差異（換季自然變動），不算紅。P1 起點沒有任命（樣本旗標關），故不拿 P1 當基準。
    if (p2a) {
        // 基準改用 P2-appoint 的即時任命（cells）；存檔若為空（savedCells 為 0）而即時非空，直接判紅，不讓空基準通過
        if (p2a.officeCells.length > 0 && p2a.savedCells.length === 0) red.push('官職存檔為空：P2-appoint 即時有任命但存檔 cityExtra 無 appointments（存檔寫入或讀取位置有問題，未判定）');
        const baseKeys = p2a.officeCells.map(cellKey);
        for (const n of nodes) {
            if (n.phase === 'P1-load' || n.phase === 'P2-load' || n.phase === 'P2-appoint') continue;
            const have = new Set<string>(n.savedCells.map(cellKey));
            const missing = baseKeys.filter((k: string) => !have.has(k));
            if (missing.length) red.push(`${n.phase} 官職少格（存檔任命）：${missing.join(',')}`);
            const gidOf = (cs: any[]) => new Map<string, string>(cs.map((c: any) => [cellKey(c), c.gid]));
            const g0 = gidOf(p2a.savedCells), gn = gidOf(n.savedCells);
            const changed = [...g0.keys()].filter((k) => gn.has(k) && gn.get(k) !== g0.get(k)).map((k) => `${k}:${g0.get(k)}→${gn.get(k)}`);
            const added = [...gn.keys()].filter((k) => !g0.has(k)).map((k) => `${k}=${gn.get(k)}`);
            if (changed.length || added.length) notes.push(`${n.phase} 官職差異（換季自然變動，不算紅）：換人 [${changed.join(', ')}] 新增 [${added.join(', ')}]`);
        }
    }
    // 官職不掉（記憶體即時任命）：基準為 P2-appoint 的 officeCells（即時任命）；P2-adv1、P2-adv2、P3-load、P3-adv1、P3-adv2 的即時任命都必須包含基準每一格。
    // 缺格即紅（記憶體清掉官職、存檔仍在的情況由此抓到）；換人、新增只列 notes。
    if (p2a) {
        const memBase = p2a.officeCells as { city: string; post: string; gid: string }[];
        if (memBase.length === 0) red.push('官職基準為空（記憶體即時任命）：P2-appoint 即時任命 0 格，未判定');
        const gidMem = (cs: any[]) => new Map<string, string>(cs.map((c: any) => [cellKey(c), c.gid]));
        const gb = gidMem(memBase);
        for (const n of nodes.filter((x) => ['P2-adv1', 'P2-adv2', 'P3-load', 'P3-adv1', 'P3-adv2'].includes(x.phase))) {
            const have = new Set<string>(n.officeCells.map(cellKey));
            const missing = [...gb.keys()].filter((k) => !have.has(k));
            if (missing.length) red.push(`${n.phase} 官職少格（記憶體即時任命）：${missing.join(',')}`);
            const gn = gidMem(n.officeCells);
            const changed = [...gb.keys()].filter((k) => gn.has(k) && gn.get(k) !== gb.get(k)).map((k) => `${k}:${gb.get(k)}→${gn.get(k)}`);
            const added = [...gn.keys()].filter((k) => !gb.has(k)).map((k) => `${k}=${gn.get(k)}`);
            if (changed.length || added.length) notes.push(`${n.phase} 官職即時差異（換人／新增，不算紅）：換人 [${changed.join(', ')}] 新增 [${added.join(', ')}]`);
        }
    }
    // P3 上繳快照不得以旗標開的計算寫入：P3 各節點快照必須與 P2-adv2 相同（或 null）
    if (p2e && p2e.tributeSnapshot) {
        for (const n of nodes.filter((x) => x.phase.startsWith('P3-'))) {
            if (n.tributeSnapshot && JSON.stringify(n.tributeSnapshot) !== JSON.stringify(p2e.tributeSnapshot)) red.push(`${n.phase} 關著推進後上繳快照被改寫（應不變）`);
        }
    }
    if (p2a) notes.push(`P2 任命格（存檔）${p2a.savedCells.length} 格：${p2a.savedCells.map(cellStr).join(', ')}`);

    // cityDev：開著時出現；關掉後 hash 不變（不被刪、不被改）
    const ref = by('P2-adv2')?.cityDev ?? null;
    if (ref && !ref.present) red.push('開著推進後 cityDev 未出現');
    if (ref && ref.present) {
        for (const n of nodes.filter((x) => x.phase.startsWith('P3-'))) {
            if (!n.cityDev.present) red.push(`${n.phase} cityDev 被刪除`);
            else if (n.cityDev.hash !== ref.hash) red.push(`${n.phase} cityDev hash 變動（關掉後應不變）`);
        }
    }

    const verdict = { color: red.length ? '紅' : '綠', reasons: red, notes, precondition: pre.length ? pre : ['成立'] };
    writeFileSync(outF, JSON.stringify({ sample: SAMPLE, nodes, verdict, errors: errors.slice(0, 5) }, null, 2));
}

if (require.main === module) run(process.argv[2]).then(() => process.exit(0), (e) => { process.stderr.write(String(e?.stack ?? e) + "\n"); process.exit(1); });
