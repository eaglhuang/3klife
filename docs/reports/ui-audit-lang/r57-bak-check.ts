/**
 * r57-bak-check.ts：stuck-save.json 的 bak 三條斷言，雙向重跑。
 *
 * 來源：樣本 git show refs/remotes/origin/cloud/B-intel:docs/reports/first-year/stuck-save.json
 *       取其 kv 的 player.save／player.save.bak／player.save.rev 灌進 MemoryStorageAdapter。
 * 程式：r57 = 17e50a1d1b69837603b3484789927bc5703b5293，r56 = 535ec419d（各自 worktree 內的 PlayerSaveService.ts）。
 * 流程：寫端 load() → save(snapshot, rev+1)；讀端另一份模組 load()。共用同一個 adapter。
 * cc 以 Module._load 攔截成空桩（Proxy，任何屬性都是空 class）。
 *
 * 四段輸出：
 *   [1] r57 存（寫端）   [2] r56 讀（讀端）
 *   [3] r56 存（寫端）   [4] r57 讀（讀端）
 *
 * 計法與判準：
 *   ① 存檔後 player.save.bak ＝ 存檔前主檔（去掉 heirCards 後，以排序鍵 JSON 字串比）。
 *      存檔前主檔不合法時，依 _writeMain 規則，bak ＝ 存檔前的 bak（壞主檔不覆蓋好備份）。
 *      讀端段：讀回的主檔 ＝ 寫端存的主檔（gameTime、leadGeneralId 比對），且 load() 沒有改從備份讀回。
 *   ② 每份 bak：JSON 可序列化、validatePlayerSaveSnapshot 不拋錯，
 *      且 gameTime.currentYear（年）、gameTime.currentSeason（季）、leadGeneralId（主將）、deck（卡組）、resources（資源）皆非 null／undefined。
 *      範圍：存前樣本的 bak、存後的 bak（寫端段）；讀端段再以讀端模組驗一次存後的 bak。
 *   ③ adapter 內 key 前綴為 player.save.bak 的份數 ≤ 1（PlayerSaveService.ts _backupKey 單槽）。
 * 綠＝該條全部通過；紅＝列出哪一項、哪段。
 *
 * 執行：TS_NODE_TRANSPILE_ONLY=1 TS_NODE_SKIP_PROJECT=1 node <cs-onoff-wt>/node_modules/ts-node/dist/bin.js <本檔>
 * 限制：只跑 plain 模式（guard=false）；不測 .slot.a／.slot.b；不走遊戲 GameSession；
 *       adapter 內部 _store 以 any 讀 key 清單（僅供計數）。
 */
import * as path from 'path';
import { execFileSync } from 'child_process';
const Module = require('module');

const R43 = '/home/user/cloud-sim-work/r43-wt';
const REF = 'refs/remotes/origin/cloud/B-intel:docs/reports/first-year/stuck-save.json';
const ROOT: Record<string, string> = {
    r57: '/home/user/cloud-sim-work/r82-wt-r57',
    r56: '/home/user/cloud-sim-work/r82-wt-r56',
};
const SVC = 'assets/scripts/core/services/PlayerSaveService.ts';
const CARRY = 'assets/scripts/core/services/SaveCarryFields.ts';
const ADAPTER = 'assets/scripts/core/storage/MemoryStorageAdapter.ts';
const MAIN = 'player.save';
const BAK = 'player.save.bak';
const REV = 'player.save.rev';
const BAK_LIMIT = 1;

// cc 桩
const ccStub: any = new Proxy({}, { get: (_t, p) => (p === '__esModule' ? false : class {}) });
const origLoad = Module._load;
Module._load = function (req: string, ...rest: unknown[]) {
    if (req === 'cc' || req.startsWith('cc/')) return ccStub;
    return origLoad.apply(this, [req, ...rest]);
};

const warnCount = { n: 0 };
console.warn = () => { warnCount.n++; };

const comparable = (v: unknown): string => JSON.stringify(v ?? null, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x as object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : x);

const unwrap = (v: any) => (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 2 && 'key' in v && 'value' in v ? v.value : v);

const FIELDS: [string, (s: any) => unknown][] = [
    ['年 gameTime.currentYear', (s) => s?.gameTime?.currentYear],
    ['季 gameTime.currentSeason', (s) => s?.gameTime?.currentSeason],
    ['主將 leadGeneralId', (s) => s?.leadGeneralId],
    ['卡組 deck', (s) => s?.deck],
    ['資源 resources', (s) => s?.resources],
];
const missingFields = (s: any): string[] => FIELDS.filter(([, f]) => f(s) === undefined || f(s) === null).map(([n]) => n);

function loadMod(root: string, rel: string): any {
    return require(path.join(root, rel));
}

function parseCheck(mod: any, v: unknown): string | null {
    if (v === null || v === undefined) return '缺（null）';
    try {
        JSON.parse(JSON.stringify(v));
        mod.validatePlayerSaveSnapshot(v);
        return null;
    } catch (e) {
        return String((e as Error).message).slice(0, 120);
    }
}

const mark = (ok: boolean) => (ok ? '綠' : '紅');

async function main(): Promise<void> {
    const sampleText = execFileSync('git', ['-C', R43, 'show', REF], { encoding: 'utf8', maxBuffer: 1 << 30 });
    const kv: { key: string; value: any }[] = JSON.parse(sampleText)['3KLifeData'].stores.kv;
    const seed: Record<string, any> = {};
    for (const item of kv) if ([MAIN, BAK, REV].includes(item.key)) seed[item.key] = unwrap(item.value);

    const seedCheck = loadMod(ROOT.r57, SVC);
    console.log('== 樣本 seed（stuck-save.json）==');
    console.log(`鍵：${Object.keys(seed).join(', ')}；rev=${JSON.stringify(seed[REV])}`);
    console.log(`存前主檔：${parseCheck(seedCheck, seed[MAIN]) === null ? '可讀' : '不可讀 ' + parseCheck(seedCheck, seed[MAIN])}；存前 bak：${parseCheck(seedCheck, seed[BAK]) === null ? '可讀' : '不可讀 ' + parseCheck(seedCheck, seed[BAK])}`);
    console.log(`存前 bak 缺欄位：${missingFields(seed[BAK]).join('、') || '無'}；存前主檔缺欄位：${missingFields(seed[MAIN]).join('、') || '無'}`);
    console.log('');

    const overall: string[] = [];

    async function direction(writer: string, reader: string, segW: number, segR: number): Promise<void> {
        const W = loadMod(ROOT[writer], SVC);
        const Rd = loadMod(ROOT[reader], SVC);
        const carry = loadMod(ROOT[writer], CARRY);
        const MemAdapter = loadMod(ROOT[writer], ADAPTER).MemoryStorageAdapter;
        const adapter = new MemAdapter();
        for (const k of [MAIN, BAK, REV]) if (seed[k] !== undefined) await adapter.set(k, seed[k]);

        const preMain = seed[MAIN];
        const preBak = seed[BAK];
        const preMainValid = parseCheck(W, preMain) === null;
        const bakKeys = (): string[] => {
            const store = (adapter as any)._store;
            const all: string[] = store instanceof Map ? [...store.keys()] : Object.keys(store);
            return all.filter((k) => k.startsWith(BAK));
        };

        // 寫端
        const ws = new W.PlayerSaveService(adapter);
        let writeErr = '';
        let writtenMain: any = null;
        try {
            const snap = await ws.load();
            const rev = await ws.loadRev();
            await ws.save(snap, rev + 1);
        } catch (e) {
            writeErr = String((e as Error).message).slice(0, 160);
        }
        const postMain = await adapter.get(MAIN);
        const postBak = await adapter.get(BAK);
        writtenMain = postMain;

        const expectBak = preMainValid ? carry.stripHeirCards(preMain) : preBak;
        const ok1 = writeErr === '' && comparable(postBak) === comparable(expectBak);
        const bakReason = writeErr ? `存檔拋錯：${writeErr}` : (ok1 ? '' : `bak 與${preMainValid ? '存前主檔' : '存前 bak'}不同`);
        const postBakErr = parseCheck(W, postBak);
        const postBakMissing = missingFields(postBak);
        const ok2 = postBakErr === null && postBakMissing.length === 0;
        const n3 = bakKeys().length;
        const ok3 = n3 <= BAK_LIMIT;
        overall.push(`[${segW}] ①${mark(ok1)} ②${mark(ok2)} ③${mark(ok3)}`);

        console.log(`== [${segW}] ${writer} 存（寫端）==`);
        console.log(`① 存後 bak ＝ ${preMainValid ? '存前主檔' : '存前 bak（主檔壞）'}：${mark(ok1)}${bakReason ? '（' + bakReason + '）' : ''}`);
        console.log(`② 存後 bak 可讀：${postBakErr === null ? '是' : '否 ' + postBakErr}；缺欄位：${postBakMissing.join('、') || '無'}：${mark(ok2)}`);
        console.log(`③ bak 份數 ${n3}（上限 ${BAK_LIMIT}）：${mark(ok3)}`);
        console.log(`  參考：存前 bak 份數 1；存後主檔 savedAt=${postMain?.savedAt ?? 'n/a'}，rev=${JSON.stringify(await adapter.get(REV))}；console.warn 累計 ${warnCount.n}`);
        console.log('');

        // 讀端
        const rs = new Rd.PlayerSaveService(adapter);
        let readErr = '';
        let readBack: any = null;
        let recovered = false;
        try {
            readBack = await rs.load();
            recovered = rs.lastLoadRecoveredFromBackup();
        } catch (e) {
            readErr = String((e as Error).message).slice(0, 160);
        }
        const readMainOk = readErr === ''
            && readBack !== null
            && comparable(readBack.gameTime) === comparable(writtenMain?.gameTime)
            && comparable(readBack.leadGeneralId) === comparable(writtenMain?.leadGeneralId)
            && !recovered;
        const rBakErr = parseCheck(Rd, await adapter.get(BAK));
        const rBakMissing = missingFields(await adapter.get(BAK));
        const okR2 = rBakErr === null && rBakMissing.length === 0;
        const okR3 = bakKeys().length <= BAK_LIMIT;
        overall.push(`[${segR}] ①${mark(readMainOk)} ②${mark(okR2)} ③${mark(okR3)}`);

        console.log(`== [${segR}] ${reader} 讀（讀端）==`);
        console.log(`① 讀回主檔 ＝ 寫端存的主檔（gameTime、主將），且未改從備份讀：${mark(readMainOk)}${readErr ? '（讀檔拋錯：' + readErr + '）' : ''}${recovered ? '（改從備份讀）' : ''}`);
        console.log(`② 讀端讀 bak：${rBakErr === null ? '可讀' : '不可讀 ' + rBakErr}；缺欄位：${rBakMissing.join('、') || '無'}：${mark(okR2)}`);
        console.log(`③ bak 份數 ${bakKeys().length}（上限 ${BAK_LIMIT}）：${mark(okR3)}`);
        console.log('');
    }

    await direction('r57', 'r56', 1, 2);
    await direction('r56', 'r57', 3, 4);

    const allGreen = overall.every((l) => !l.includes('紅'));
    console.log('== 總結 ==');
    for (const l of overall) console.log(l);
    console.log(`結論：${allGreen ? '三條全綠' : '有紅（見上）'}`);
    process.exitCode = allGreen ? 0 : 1;
}

main().catch((e) => {
    console.log('腳本例外：' + String((e as Error).stack ?? e).slice(0, 400));
    process.exitCode = 2;
});
