/* eslint-disable */
// 複製到工作樹 tests/zzSwap.ts 執行。mode: enrich（v64 補狀態）| load（讀入→存）| reload（再讀→存）
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
const NOW = Date.UTC(2026, 11, 28);
export async function run(mode: string, inF: string, outF: string): Promise<void> {
    let a = 20261228; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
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
    console.log = () => {}; console.info = () => {}; console.debug = () => {}; console.warn = () => {};
    console.error = (...x: any[]) => { errors.push(`${x[0]} ${x[1]?.message ?? x[1] ?? ''}`.slice(0, 160)); };
    const data = (n: string): any => JSON.parse(readFileSync(join(__dirname, '../assets/resources', n + '.json'), 'utf8'));
    const { services } = require('../assets/scripts/core/managers/ServiceLoader');
    services().initialize();
    const s = services() as any;
    s.resource.loadJson = async (p: string) => data(p);
    await s.loadRewardConfig?.();
    const session = s.session;
    session.setRosterStore(s.rosterStore); session.setAutoSave(true); session.setGeneralTemplates(data('data/generals')); session.configureFamily(data('data/family-config'));
    const flush = () => new Promise((r) => setTimeout(r, 60));
    if (!await session.load()) throw new Error('load() 回傳失敗');
    await flush();
    const info: any = { t: `Y${session.gameTime.currentYear}S${session.gameTime.currentSeason}` };
    const alive = () => session.roster.filter((g: any) => g.status !== 'Dead' && !g.captivity);
    const can = (id: string) => (session.checkSortieDeployable ?? session.checkDeployable).call(session, id).eligible;
    const leadOf = () => session.resolveLeadGeneralId(session.leadGeneralId ?? session.roster[0].id);
    const eligible = () => alive().filter((g: any) => can(g.id)).map((g: any) => g.id).sort();
    if (mode === 'enrich') {
        const made: Record<string, string> = {};
        const step = async (name: string, f: () => any) => { try { made[name] = String(await f()); } catch (e: any) { made[name] = '失敗 ' + String(e.message).slice(0, 80); } };
        await step('配偶', () => { if (session.spouseIds().length) return '真流程（driver 已娶）'; const m = session.enrollMatchmakerSpouse(0); return `媒人 ok=${m.ok} ${m.reason ?? ''}`; });
        const { LocalGachaService } = require('../assets/scripts/core/services/LocalGachaService');
        const gacha = new LocalGachaService({ readPity: () => session.gachaPityBook, writePity: (b: any) => session.setGachaPityBook(b), readWallet: () => session.gachaWalletSave, writeWallet: (w: any) => session.setGachaWalletSave(w), revision: () => session.gachaRevision, enroll: () => undefined });
        await step('抽卡保底', async () => { gacha.grantCurrency('gold', 5000); for (let i = 0; i < 3; i++) await gacha.performGoldSummon(1, data('data/generals')); return '真抽卡 3 次（金幣為腳本加發）'; });
        await step('月卡', () => { session.activateMonthlyCard(NOW); return `開通+領取 加速卡=${session.claimMonthlyCardDaily(NOW)}`; });
        await step('受傷', async () => { const g = alive().filter((x: any) => x.id !== session.leadGeneralId && x.age >= 20).pop(); const before = g.maxLifespan;
            await session.recordBattle([g.id], 'enemy-win', { stageId: 'MIL_EASY_01', battleClaimId: 'swap-injury', hpRatioAfterBattle: { [g.id]: 0.1 } } as any);
            return `${g.id} maxLifespan ${before ?? '缺'}->${session.roster.find((x: any) => x.id === g.id)?.maxLifespan}`; });
        await step('師徒', () => { const l = alive().filter((x: any) => x.age >= 20);
            (session as any)._legendaryMentoringUsedIds = [l[0].id];
            session.queueGachaMentorDraw({ drawn: [JSON.parse(JSON.stringify(data('data/generals')[0]))], time: { currentYear: session.gameTime.currentYear, currentSeason: session.gameTime.currentSeason }, poolId: 'mentor' });
            return `傳道紀錄 ${l[0].id} 腳本寫入；待領師傅抽卡用真函式 queueGachaMentorDraw`; });
        await session.save(); await flush();
        const p = store.get('player.save');
        const fam = p.familyState?.members ?? [];
        info.made = made;
        info.counts = { 名冊: p.roster.length, 配偶: fam.filter((m: any) => m.kind === 'spouse').length, 子女類: fam.filter((m: any) => /child|adopted|born/.test(m.kind)).length, 親生子女: p.roster.filter((g: any) => g.id.startsWith('child-')).length, 傳道: (p.legendaryMentoringUsedIds ?? []).length, 待領師傅: (p.gachaMentorJournal ?? []).length, 保底: Object.keys(p.gachaPity ?? {}).length, 月卡: !!p.monthlyCard, 成員種類: [...new Set(fam.map((m: any) => m.kind))] };
        writeFileSync(outF, JSON.stringify({ name: dump.name, note: dump.note, meta: { made, counts: info.counts, lead: leadOf(), eligible: eligible() }, store: [...store], ls: [...mirror] }));
    } else {
        const flags: any = { isReworkSave: session.isReworkSave(), isCivilianYear: session.isCivilianYear(), _firstYearRework: (session as any)._firstYearRework, seasonGateStageId: session.seasonGateStageId(), hasMetAmi: session.hasMetAmi() };
        const lead = leadOf();
        info.flags = flags; info.lead = lead; info.eligible = eligible(); info.leadOk = can(lead); info.leadBarred = session.isReworkSortieBarred(lead);
        info.mem = JSON.parse(JSON.stringify(session.createSnapshot(new Date(0))));
        await session.save(); await flush();
        info.errors = errors.slice(0, 5);
        writeFileSync(outF, JSON.stringify({ name: dump.name, info, meta: dump.meta, store: [...store], ls: [...mirror] }));
    }
    if (mode === 'enrich') process.stdout.write(`  ${dump.name} ${info.t} ${JSON.stringify(info.made)} ${JSON.stringify(info.counts)}\n`);
}
