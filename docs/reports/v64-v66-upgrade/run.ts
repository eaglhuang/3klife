/* eslint-disable */
// 單一行程做一個階段：讀入存檔 dump → 操作 → 寫出 dump＋資訊。mode: load|save|season|play|cer|cerAgain|mkcer
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
export async function run(mode: string, inF: string, outF: string): Promise<void> {
    let a = 20261227; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const dump = JSON.parse(readFileSync(inF, 'utf8'));
    const { MemoryStorageAdapter } = require('../assets/scripts/core/storage/MemoryStorageAdapter');
    const store = new Map<string, any>(dump.store);
    const P = MemoryStorageAdapter.prototype as any;
    P.get = async function (k: string) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : null; };
    P.set = async function (k: string, v: unknown) { store.set(k, JSON.parse(JSON.stringify(v))); };
    P.delete = async function (k: string) { store.delete(k); };
    P.setIfMatches = async function (k: string, ok: any, entries: [string, unknown][]) { if (!ok(store.has(k) ? store.get(k) : null)) return false; for (const [x, y] of entries) await this.set(x, y); return true; };
    const ls = require('cc').sys.localStorage;
    const mirror = new Map<string, string>(dump.ls);
    for (const [k, v] of dump.ls) ls.setItem(k, v);
    const s0 = ls.setItem.bind(ls), r0 = ls.removeItem.bind(ls);
    ls.setItem = (k: string, v: any) => { mirror.set(k, String(v)); s0(k, v); };
    ls.removeItem = (k: string) => { mirror.delete(k); r0(k); };
    const errors: string[] = [];
    console.log = () => {}; console.info = () => {}; console.debug = () => {};
    console.warn = (...x: any[]) => { errors.push('W ' + `${x[0]} ${x[1]?.message ?? ''}`.slice(0, 160)); };
    console.error = (...x: any[]) => { errors.push('E ' + `${x[0]} ${x[1]?.message ?? x[1] ?? ''}`.slice(0, 160)); };
    const data = (n: string): any => JSON.parse(readFileSync(join(__dirname, '../assets/resources', n + '.json'), 'utf8'));
    const { services } = require('../assets/scripts/core/managers/ServiceLoader');
    const { GAME_SESSION_EVENTS } = require('../assets/scripts/core/managers/GameSession');
    services().initialize();
    const s = services() as any;
    s.resource.loadJson = async (p: string) => data(p);
    await s.loadRewardConfig(); // 真遊戲開機時載入；少了它 reward.claim 一律失敗
    const session = s.session;
    session.setRosterStore(s.rosterStore); session.setAutoSave(true); session.setGeneralTemplates(data('data/generals')); session.configureFamily(data('data/family-config'));
    const { AnnualRankingManager } = require('../assets/scripts/core/systems/annual_ranking/AnnualRankingManager');
    AnnualRankingManager.getInstance().setConfig(data('data/annual-ranking-config'));
    const { LocalGachaService } = require('../assets/scripts/core/services/LocalGachaService');
    const { GachaWalletPort } = require('../assets/scripts/core/api/localserver/GachaWalletPort');
    const gacha = new LocalGachaService({ readPity: () => session.gachaPityBook, writePity: (b: any) => session.setGachaPityBook(b),
        readWallet: () => session.gachaWalletSave, writeWallet: (w: any) => session.setGachaWalletSave(w), revision: () => session.gachaRevision, enroll: () => undefined });
    s.bindWalletAuthority(new GachaWalletPort(gacha)); // 同大廳 start() 的接線
    const panels = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
    const ctx: any = { panelT: (k: string) => k, generals: data('data/generals'), year1Goals: null };
    const loaded = await session.load();
    if (!loaded) throw new Error('load() 回傳失敗');
    const flush = () => new Promise((r) => setTimeout(r, 50));
    await flush();
    const claims: any[] = []; const pending: Promise<any>[] = [];
    s.event.on(GAME_SESSION_EVENTS.YearEnded, (p: any) => { if (p?.year > 0) pending.push(panels.settleYearEndReward(ctx, p.year).claim.then((c: any) => claims.push([p.year, c.ok]))); });
    const T = () => `Y${session.gameTime.currentYear}S${session.gameTime.currentSeason}`;
    const info: any = { t0: T() };
    const advance = async (n: number) => { for (let i = 0; i < n; i++) { await session.advanceSeason(Date.UTC(2026, 11, 28)); await Promise.all(pending.splice(0)); await flush(); } };
    const books = () => ({
        ledgerYear: AnnualRankingManager.getInstance().ledger.currentYear,
        honor: session.honorWallSlice().honorWallRecords.map((r: any) => r.year),
        rewarded: session.roster.reduce((n: number, g: any) => n + (session.lifeProfileOf(g.id)?.events.filter((e: any) => e.type === 'rewarded').length ?? 0), 0),
        goals: JSON.stringify(session.year1Goals), silver: session.silverLedger.silverBalance(), last: session.lastCeremonyRecord,
    });
    if (mode === 'save') await session.save();
    if (mode === 'season') { await advance(1); await session.save(); }
    if (mode === 'play') { await advance(8); await session.save(); }
    if (mode === 'mkcer') { // v64：秋季有戰功 → 換季到隔年 → 歲末結算，典禮不看
        const { AnnualRankingHook } = require('../assets/scripts/core/systems/annual_ranking/AnnualRankingHook');
        AnnualRankingHook.recordBattle({ generalId: session.roster[0].id, kills: 4000, enemyPower: 0 });
        await advance(2); await session.save();
    }
    if (mode === 'cer' || mode === 'cerAgain') {
        info.before = books();
        const restore = async () => { const y = panels.restoreUnfinishedCeremony(ctx); await panels.retryYearEndReward(ctx); await flush(); await flush(); return y; };
        info.first = await restore();
        info.after = books();
        info.second = await restore();
        info.after2 = books();
        await session.save();
    }
    await flush();
    info.t1 = T(); info.claims = claims; info.books = books();
    info.errors = [...new Set(errors)].slice(0, 8);
    const snap = JSON.parse(JSON.stringify(session.createSnapshot(new Date(0))));
    writeFileSync(outF, JSON.stringify({ name: dump.name, note: dump.note, store: [...store], ls: [...mirror], snap, info }));
    process.stdout.write(`  ${mode} ${info.t0}->${info.t1} claims=${JSON.stringify(claims)} ${errors.filter((e) => e.startsWith('E ')).slice(0, 2).join(' | ')}\n`);
}
