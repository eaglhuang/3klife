/* eslint-disable */
// 複製到工作樹 tests/zzSwap.ts 執行（由 accept.sh 呼叫）。
// mode: load（讀入→存）｜reload（同 load，給再讀用）｜off（自動存關閉：讀檔不得寫任何東西）｜seq（同進程：讀 A→換成 B 再讀，輸出 B）
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
const NOW = Date.UTC(2026, 11, 28);
export async function run(mode: string, inF: string, outF: string): Promise<void> {
    let a = 20261228; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const files = inF.split(',');
    const dump = JSON.parse(readFileSync(files[0], 'utf8'));
    const { MemoryStorageAdapter } = require('../assets/scripts/core/storage/MemoryStorageAdapter');
    const store = new Map<string, any>(dump.store);
    let writes = 0; const writeKeys: string[] = [];
    const P = MemoryStorageAdapter.prototype as any;
    P.get = async function (k: string) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : null; };
    P.set = async function (k: string, v: unknown) { writes++; writeKeys.push('set:' + k); store.set(k, JSON.parse(JSON.stringify(v))); };
    P.delete = async function (k: string) { writes++; writeKeys.push('del:' + k); store.delete(k); };
    P.setIfMatches = async function (k: string, ok: any, entries: [string, unknown][]) { if (!ok(store.has(k) ? store.get(k) : null)) return false; for (const [x, y] of entries) await this.set(x, y); return true; };
    const ls = require('cc').sys.localStorage;
    const mirror = new Map<string, string>(dump.ls);
    for (const [k, v] of dump.ls) ls.setItem(k, v);
    const s0 = ls.setItem.bind(ls), r0 = ls.removeItem.bind(ls);
    ls.setItem = (k: string, v: any) => { writes++; writeKeys.push('ls:' + k); mirror.set(k, String(v)); s0(k, v); };
    ls.removeItem = (k: string) => { writes++; writeKeys.push('lsdel:' + k); mirror.delete(k); r0(k); };
    const errors: string[] = [];
    console.log = () => {}; console.info = () => {}; console.debug = () => {}; console.warn = () => {};
    console.error = (...x: any[]) => { errors.push(`${x[0]} ${x[1]?.message ?? x[1] ?? ''}`.slice(0, 160)); };
    const data = (n: string): any => JSON.parse(readFileSync(join(__dirname, '../assets/resources', n + '.json'), 'utf8'));
    // cityTribute 單開（V66_ONLY=cityTribute）：服務建立前蓋過預設，其餘 v66 開關不動。舊版無此模組時記 false 並留錯誤字串。
    let cityTributeOn = false; let cityTributeErr = '';
    try {
        const { setV66Switch } = require('../assets/scripts/core/systems/V66Switches');
        const { cityTributeFlagged } = require('../assets/scripts/core/systems/CityTribute');
        if (process.env.V66_ONLY === 'cityTribute') setV66Switch('cityTribute', true);
        cityTributeOn = cityTributeFlagged() === true;
    } catch (e: any) { cityTributeErr = String(e?.message ?? e).slice(0, 160); }
    const { services } = require('../assets/scripts/core/managers/ServiceLoader');
    services().initialize();
    const s = services() as any;
    s.resource.loadJson = async (p: string) => data(p);
    await s.loadRewardConfig?.();
    const session = s.session;
    session.setRosterStore(s.rosterStore); session.setAutoSave(mode !== 'off'); session.setGeneralTemplates(data('data/generals')); session.configureFamily(data('data/family-config'));
    const flush = () => new Promise((r) => setTimeout(r, 60));
    const alive = () => session.roster.filter((g: any) => g.status !== 'Dead' && !g.captivity);
    const can = (id: string) => (session.checkSortieDeployable ?? session.checkDeployable).call(session, id).eligible;
    const leadOf = () => session.resolveLeadGeneralId(session.leadGeneralId ?? session.roster[0].id);
    const eligible = () => alive().filter((g: any) => can(g.id)).map((g: any) => g.id).sort();
    const loadOnce = async () => {
        const t0 = process.hrtime.bigint();
        if (!await session.load()) throw new Error('load() 回傳失敗');
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        await flush();
        return ms;
    };
    const info: any = { t: `Y${session.gameTime.currentYear}S${session.gameTime.currentSeason}` };
    info.cityTributeOn = cityTributeOn; if (cityTributeErr) info.cityTributeErr = cityTributeErr;
    const probe = async () => {
        const flags: any = { isReworkSave: session.isReworkSave(), isCivilianYear: session.isCivilianYear(), _firstYearRework: (session as any)._firstYearRework, seasonGateStageId: session.seasonGateStageId(), hasMetAmi: session.hasMetAmi() };
        const lead = leadOf();
        info.t = `Y${session.gameTime.currentYear}S${session.gameTime.currentSeason}`;
        info.flags = flags; info.lead = lead; info.eligible = eligible(); info.leadOk = can(lead); info.leadBarred = session.isReworkSortieBarred(lead);
        info.mem = JSON.parse(JSON.stringify(session.createSnapshot(new Date(0))));
    };
    info.loadMs = await loadOnce();
    if (mode === 'seq') {
        // 換存檔：同一進程、同一服務，先讀 A（已讀），再把 B 的儲存與 localStorage 換進來後重讀
        const B = JSON.parse(readFileSync(files[1], 'utf8'));
        store.clear(); for (const [k, v] of B.store) store.set(k, v);
        for (const k of [...mirror.keys()]) { mirror.delete(k); r0(k); }
        for (const [k, v] of B.ls) { mirror.set(k, v); s0(k, v); }
        info.loadMs = await loadOnce();
    }
    await probe();
    if (mode === 'off') {
        info.writesAfterLoad = writes; info.writeKeys = [...new Set(writeKeys)].slice(0, 12); // 關閉自動存檔時，讀檔不得寫入任何東西
    } else if (mode === 'seq') {
        info.writesAfterLoad = writes; // 不存檔：換檔後的存檔會被分頁版本守門擋（E190），與本比對無關
    } else {
        await session.save(); await flush();
        info.writesAfterLoad = writes;
    }
    info.errors = errors.slice(0, 5); info.bytes = Buffer.byteLength(JSON.stringify(store.get('player.save')));
    writeFileSync(outF, JSON.stringify({ name: dump.name, info, meta: dump.meta, store: mode === 'seq' ? dump.store : [...store], ls: mode === 'seq' ? dump.ls : [...mirror], inStore: dump.store, inLs: dump.ls }));
}
