// 一個「遊戲分頁」：走 ServiceLoader 正式組裝（bindSaveStorage 原樣），儲存體換成可跨重開保留的記憶體。
// reboot 會清掉 assets/ 的 require 快取（等同重新載入網頁），tests/ 的 cc stub（含 localStorage）與存檔保留。
import * as fs from 'fs';
import * as path from 'path';

export const REPO = process.cwd();
const A = path.join(REPO, 'assets/scripts');
export const req = (p: string): any => require(path.join(A, p));
export const json = (p: string): any => JSON.parse(fs.readFileSync(path.join(REPO, 'assets/resources', p + '.json'), 'utf8'));

export const clock = { now: Date.UTC(2026, 11, 25, 4) };
export const rand = { state: 1 };
export function mulberry(seed: number): () => number {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const RealDate = Date;
(global as any).Date = class extends RealDate {
    constructor(...a: any[]) { if (a.length === 0) super(clock.now); else super(...(a as [any])); }
    static now() { return clock.now; }
};
export const warnings: Record<string, number> = {};
const cap = (...a: any[]) => { const k = a.map((x) => (x instanceof Error ? x.message : typeof x === 'string' ? x : '')).join(' ').slice(0, 140); warnings[k] = (warnings[k] || 0) + 1; };
export const out = console.log.bind(console);
console.log = console.info = console.debug = () => {};
console.warn = console.error = cap;

export interface World {
    s: any; S: any; gacha: any; adapter: any; gens: any[]; bonding: any;
}

export async function boot(adapter: any | null, fresh: { seed: number } | null): Promise<World> {
    for (const k of Object.keys(require.cache)) if (k.startsWith(A + path.sep)) delete require.cache[k];
    const { sys } = require('cc');
    if (fresh) sys.localStorage.clear?.();
    const { services } = req('core/managers/ServiceLoader');
    const { MemoryStorageAdapter } = req('core/storage/MemoryStorageAdapter');
    const s: any = services();
    const store = adapter ?? new MemoryStorageAdapter();
    // 新模組的 MemoryStorageAdapter 換類別了，沿用舊實例即可（介面相同）
    s.createSaveStorageAdapter = () => store;
    s.resource.loadJson = async (p: string) => json(p);
    s.initialize();
    const gens = (() => { const g = json('data/generals'); return Array.isArray(g) ? g : g.generals ?? g.data; })();
    const S = s.session;
    S.setGeneralTemplates(gens);
    await s.loadStarterYouthConfig(); await s.loadStarterSeedlingConfig(); await s.loadSeasonModifiers();
    await s.prepareBreeding(); await s.loadBloodlineRuleTables(); await s.loadRewardConfig();
    await s.loadQuickResolveConfig(); await s.loadFactorDictionary?.(); await s.loadSkills?.(); await s.loadHistoricalPairs?.(); await s.loadNpcFriendMentors?.(); await s.loadUltimateDefinitions?.();
    // 轉蛋錢包：接法照 LobbyScene._localGachaService
    const { LocalGachaService } = req('core/services/LocalGachaService');
    const save = () => { void S.save().catch(cap); };
    let batching = false;
    const gacha = new LocalGachaService({
        readPity: () => S.gachaPityBook, writePity: (b: any) => { S.setGachaPityBook(b); if (!batching) save(); },
        readWallet: () => S.gachaWalletSave, writeWallet: (w: any) => { S.setGachaWalletSave(w); if (!batching) save(); },
        revision: () => S.gachaRevision,
        enroll: (results: any[]) => {
            if (results[0]?.poolId !== 'SUPPORT_CARD_01') S.enrollGenerals(results.map((e) => e.general), { rebirthOnDuplicate: true, fromGacha: true });
            S.queueGachaMentorDraw({ drawn: results.map((e) => e.general), time: { ...S.gameTime }, poolId: results[0]?.poolId });
        },
        batch: (fn: () => void) => { batching = true; try { fn(); } finally { batching = false; } save(); },
    }, () => S.randomSource());
    const { GachaWalletPort } = req('core/api/localserver/GachaWalletPort');
    s.bindWalletAuthority(new GachaWalletPort(gacha));
    if (fresh) {
        await S.startNewGameWithStarters(fresh.seed, gens, {});
        await s.prepareBreeding();
    } else {
        const ok = await S.load();
        if (!ok) throw new Error('讀檔回傳 false');
    }
    await s.bindMissionData({ gold: () => gacha.getCurrencyAmount('gold'), spend: (n: number) => gacha.spendCurrency('gold', n), grant: (n: number) => { gacha.grantCurrency('gold', n); } });
    const world: World = { s, S, gacha, adapter: store, gens, bonding: null };
    return world;
}

/** 目前磁碟上的存檔（所有 key），排除時間戳 */
export async function dumpStore(adapter: any): Promise<Record<string, string>> {
    const map: Map<string, any> = adapter._store ?? adapter.store ?? adapter._data ?? adapter.data;
    if (!map) throw new Error('找不到記憶體存檔的內部表');
    const res: Record<string, string> = {};
    for (const [k, v] of map.entries()) res[k] = typeof v === 'string' ? v : JSON.stringify(v);
    return res;
}
