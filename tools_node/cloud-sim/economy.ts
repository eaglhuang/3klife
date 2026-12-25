/**
 * 第 3 項：經濟十年（40 季）模擬。走正式的 GameSession：換季、府庫發薪、內政、大廳任務、戰後入帳、太守府、每日靈玉。
 * 玩家行為是下面 PROFILES 的固定假設（不是真人資料）。
 * 用法：node tools_node/cloud-sim/sim.js --script tools_node/cloud-sim/economy.ts [--seeds 24] [--seasons 40] [--out 檔]
 */
import { assertOfficialEconomyStart } from './guard';
import { BATTLE_AFTERMATH_TUNING, quickSortieCost } from '../../assets/scripts/core/systems/BattleAftermath';
import { adviseDomesticTask } from '../../assets/scripts/core/systems/DomesticAdvice';
import { domesticOutputFor } from '../../assets/scripts/core/systems/DomesticTasks';
import { goldToSilver } from '../../assets/scripts/shared/economy/CurrencyExchange';
import { clampMorale } from '../../assets/scripts/core/systems/CityEconomy';
import * as fs from 'fs';
import * as path from 'path';
import { boot, out, readJson, rng } from './battle-core';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { parseSeasonPayrollConfig } from '../../assets/scripts/core/economy/SeasonPayrollRule';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { realBundle } from '../../tests/mission/missionTestKit';

const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };

interface Profile {
    name: string;
    /** 每個有玩的現實日推進幾季；每週玩幾天 */
    seasonsPerDay: number; daysPerWeek: number;
    domestic: boolean; missions: number; battles: number; winRate: number; unitsPerBattle: number;
    minigames: number; outing: boolean; upgrade: boolean; recruitAbove: number; pullAt: number;
}
const PROFILES: Profile[] = [
    { name: '休閒', seasonsPerDay: 1, daysPerWeek: 3, domestic: true, missions: 1, battles: 1, winRate: 0.7, unitsPerBattle: 6, minigames: 1, outing: false, upgrade: false, recruitAbove: Infinity, pullAt: 1350 },
    { name: '一般', seasonsPerDay: 2, daysPerWeek: 7, domestic: true, missions: 3, battles: 3, winRate: 0.75, unitsPerBattle: 8, minigames: 3, outing: true, upgrade: true, recruitAbove: 8000, pullAt: 1350 },
    // 新手壓力情境（--profile 指名才跑）
    { name: '新手不理內政', seasonsPerDay: 1, daysPerWeek: 3, domestic: false, missions: 1, battles: 2, winRate: 0.5, unitsPerBattle: 6, minigames: 0, outing: false, upgrade: false, recruitAbove: Infinity, pullAt: Infinity },
    { name: '新手猛打常輸', seasonsPerDay: 1, daysPerWeek: 3, domestic: true, missions: 0, battles: 5, winRate: 0.4, unitsPerBattle: 10, minigames: 0, outing: false, upgrade: true, recruitAbove: Infinity, pullAt: Infinity },
    { name: '認真', seasonsPerDay: 4, daysPerWeek: 7, domestic: true, missions: 6, battles: 8, winRate: 0.85, unitsPerBattle: 10, minigames: 9, outing: true, upgrade: true, recruitAbove: 4000, pullAt: 1350 },
];
const ROSTER = ['zhang-he', 'zhang-liao', 'cao-cao', 'guan-yu', 'liu-bei', 'zhuge-liang', 'zhou-yu', 'huang-zhong', 'ma-chao', 'taishi-ci'];
type Cur = 'walletGold' | 'treasury' | 'food' | 'silver' | 'jade';
const CURS: Cur[] = ['walletGold', 'treasury', 'food', 'silver', 'jade'];
type Flow = Record<string, Partial<Record<Cur, number>>>;

// 府庫兩案（只在執行期改，不動遊戲檔）：--cap-base 府庫金基礎上限、--overflow silver|morale
const RC = require('../../assets/scripts/core/systems/ResourceCap');
const capBase = Number(arg('cap-base', String(RC.BASE_RESOURCE_CAPS.gold)));
if (capBase !== RC.BASE_RESOURCE_CAPS.gold) RC.goldCapOfLevel = (level: number): number => capBase + RC.GOLD_CAP_PER_GOVERNOR_LEVEL * (Math.max(1, Math.floor(level || 1)) - 1);
const overflow = arg('overflow', '');
const GOLD_PER_MORALE = 150;

async function play(p: Profile, seed: number, seasons: number): Promise<{ rows: Array<Record<Cur, number>>; flow: Flow; notes: Record<string, number>; errors: Record<string, number>; minFood: number; cross: number; early: Array<Record<string, number>> }> {
    services().initialize();
    const svc = services() as any;
    const s = services().session;
    const bag: Record<string, number> = { gold: 1000, gems: 1500 };
    svc.applyRewardConfig();
    services().bindWalletAuthority({
        balance: (c: string) => bag[c] ?? 0,
        spend: (c: string, a: number) => { if ((bag[c] ?? 0) < a) return false; bag[c] -= a; return true; },
        snapshot: () => ({ ...bag }),
        credit: (c: string, a: number) => { bag[c] = (bag[c] ?? 0) + a; },
    } as never);
    s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    // 正式開局（6 名初始名將＋少年名將＋幼苗，將階 0）。--heavy-roster 是壓力情境：另塞 10 名二階名將，不是正式開局
    const heavy = process.argv.includes('--heavy-roster');
    if (heavy) s.startNewGame(seed); else await s.startNewGameWithStarters(seed, readJson('data/generals') as any[]);
    s.setAutoSave(false);
    s.setDailyJadeServerProbe(() => false);
    s.configureFamily(readJson('data/family-config'));
    const all = readJson('data/generals') as any[];
    if (heavy) await s.addGenerals(ROSTER.map((id) => ({ ...all.find((g) => g.id === id), generalRank: 2 })));
    else assertOfficialEconomyStart(s);
    const team: string[] = heavy ? ROSTER : s.roster.map((g: any) => g.id);
    const gold = { gold: () => bag.gold, spend: (n: number) => { if (bag.gold < n) return false; bag.gold -= n; return true; }, grant: (n: number) => { bag.gold += n; } };
    s.bindMissionData(realBundle(), gold);
    const payroll = parseSeasonPayrollConfig(readJson('data/season-payroll.provisional'))!;
    const rand = rng(seed * 7919);
    let carry = 0;
    const flow: Flow = {}; const notes: Record<string, number> = {}; const errors: Record<string, number> = {};
    const note = (k: string, v = 1): void => { notes[k] = (notes[k] ?? 0) + v; };
    const snap = (): Record<Cur, number> => ({ walletGold: bag.gold, treasury: s.treasuryGold ?? 0, food: s.military.food, silver: s.silverLedger.silverBalance(), jade: bag.gems });
    const step = async (label: string, fn: () => unknown): Promise<void> => {
        const a = snap();
        try { await fn(); await new Promise((r) => setImmediate(r)); } catch (e) { const k = `${label}: ${String((e as Error).message).slice(0, 90)}`; errors[k] = (errors[k] ?? 0) + 1; }
        const b = snap();
        for (const c of CURS) if (b[c] !== a[c]) { flow[label] ??= {}; flow[label][c] = (flow[label][c] ?? 0) + b[c] - a[c]; }
    };
    const rows: Array<Record<Cur, number>> = [snap()];
    const early: Array<Record<string, number>> = [];
    let minFood = Infinity; let epoch = Date.parse('2027-01-01T04:00:00Z'); let playedToday = p.seasonsPerDay;
    for (let q = 0; q < seasons; q += 1) {
        if (playedToday >= p.seasonsPerDay) {
            playedToday = 0;
            // 換日：每週只玩 daysPerWeek 天，其餘跳過
            do { epoch += 86_400_000; } while (p.daysPerWeek < 7 && new Date(epoch).getUTCDay() % 2 === 0);
            await step('登入靈玉', async () => { s.recordLoginAt(epoch, gold.grant); await new Promise((r) => setTimeout(r, 5)); });
            await step('每日補給', () => s.claimDailySubsidy(epoch, bag.gold, gold.grant));
            if (p.outing) await step('出巡靈玉', () => s.claimOutingDailyJade(epoch));
        }
        playedToday += 1;
        // 內政照遊戲的「這季建議」（DomesticAdvice.adviseDomesticTask），不自己訂規則
        if (p.domestic) await step('內政', () => {
            const sx = s as any;
            const pick = adviseDomesticTask({ ...sx.domesticLedger, outputOf: (t: any) => domesticOutputFor(t, null, sx.magistrateGoldBonus, sx.domesticOutputMultiplier(t)).amount });
            if (pick) { note(`內政:${pick.task}`); s.chooseDomesticTask(pick.task, gold.grant); }
        });
        await step('大廳任務(派遣成本)', async () => {
            const svcM = s.missionService as any;
            const board = svcM.getBoard();
            const open = (board.value ?? board.data)?.missions?.filter((m: any) => m.status === 'OPEN') ?? [];
            let done = 0;
            for (const m of open) {
                if (done >= p.missions) break;
                const r = await svcM.dispatch({ requestId: s.nextMissionRequestId(), missionId: m.id, generalIds: 'delegate' });
                if (r.ok) done += 1; else note(`派遣失敗:${r.error?.code ?? r.code}`);
            }
            note('派出任務', done);
        });
        for (let b = 0; b < p.battles; b += 1) {
            const wipe = arg('battle', 'quick') === 'wipe';
            const troops = s.military.cityTroops;
            if (troops < 500) note('兵源不足一隊(保底出一隊)');
            const win = rand() < p.winRate;
            let lostGold = 0;
            if (win) {
                const room = Math.max(0, RC.goldCapOfLevel(s.territoryLevel) - (s.treasuryGold ?? 0));
                lostGold = Math.max(0, BATTLE_AFTERMATH_TUNING.rewards.win.gold - room);
                note('超限少拿的金', lostGold);
                note('勝場');
                if (room <= 0) { note('勝場拿不到金'); if (notes['首次拿不到金的季'] === undefined) notes['首次拿不到金的季'] = q + 1; }
                else if (room < 150) note('勝場金被截短');
            }
            // wipe：最多 6 隊步兵（每隊 500 兵、10 糧），全部打光
            const squads = Math.max(1, Math.min(6, Math.floor(troops / 500)));
            const cost = wipe ? { lostTroops: Math.min(troops, squads * 500), foodSpent: squads * 10 } : quickSortieCost(win ? 'win' : 'loss', troops);
            if (s.military.food < cost.foodSpent) note('戰前糧不足');
            await step('出戰(戰後入帳與糧耗)', () => s.recordBattle(team.slice(b % (team.length - 3), b % (team.length - 3) + 3), (win ? 'player-win' : 'enemy-win') as any, wipe ? { sortie: cost } : { offBoard: true }));
            note('戰鬥');
            // 府庫兩案的 (乙)：超過上限的部分改發（模擬器自己加，遊戲沒有）
            if (lostGold > 0 && overflow === 'silver') { s.silverLedger.creditSilver(goldToSilver(lostGold)!); note('改發銀兩', goldToSilver(lostGold)!); }
            if (lostGold > 0 && overflow === 'morale') {
                carry += lostGold; const add = Math.floor(carry / GOLD_PER_MORALE); carry -= add * GOLD_PER_MORALE;
                const c = s as any; const before = c._cityEconomy.morale;
                c._cityEconomy = { ...c._cityEconomy, morale: clampMorale(before + add) };
                note('改加民心', c._cityEconomy.morale - before); note('民心已滿而浪費', add - (c._cityEconomy.morale - before));
            }
        }
        // 小遊戲銀兩：好 35／普 15／差 4，依 5:4:1 出現（依遊戲資料的區間取中值；直接記入銀兩帳本，不跑小遊戲本身）
        await step('小遊戲銀兩(假設)', () => { for (let i = 0; i < p.minigames; i += 1) { const x = rand(); s.silverLedger.creditSilver(x < 0.5 ? 35 : x < 0.9 ? 15 : 4); } });
        if (p.upgrade) await step('太守府升級', () => { const r = s.orderTerritoryUpgrade(gold.spend); if (r.ok) note('升級'); });
        // 會升太守府的玩家先存錢升到滿級，滿級後才拿多的金去招募
        if (bag.gold >= p.recruitAbove && (!p.upgrade || s.territoryLevel >= 5)) await step('招募館(3000金)', () => { gold.spend(3000); note('招募'); });
        while (bag.gems >= p.pullAt) await step('靈玉十連(1350)', () => { bag.gems -= 1350; note('十連'); });
        let payload: any = null;
        await step('換季結算(任務收益/紅利/他國)', async () => { payload = await s.advanceSeason(epoch); });
        await step('他國來襲獲勝金', () => { for (const b of payload?.rivalBattles ?? []) if (b.goldReward > 0) gold.grant(b.goldReward); });
        await step('季末掛單', () => s.planSeasonEndListings());
        await step('季末NPC採購', () => s.planSeasonEndNpcBuys(services().api));
        const first = s.treasuryGold === null;
        await step(first ? '第一次發薪(含開局撥款)' : '府庫發薪(含收成/稅)', async () => {
            const rep = await s.settleSeasonPayroll(payroll);
            if (rep) { note('欠薪人次', rep.unpaid.length); note('下野人數', rep.departedNames.length); }
        });
        await step('缺糧下架', () => s.applySeasonEndGrainDelist(payroll));
        rows.push(snap());
        early.push({ troops: s.military.cityTroops, noFood: notes['缺糧沒打'] ?? 0, noTroops: notes['缺兵沒打'] ?? 0, unpaid: notes['欠薪人次'] ?? 0, left: notes['下野人數'] ?? 0 });
        note('糧倉滿', s.military.food >= s.military.foodCap ? 1 : 0);
        minFood = Math.min(minFood, s.military.food);
    }
    note('太守府等級', s.territoryLevel);
    note('第40季民心', (s as any)._cityEconomy.morale);
    note('第40季名冊人數', s.roster.length);
    note('府庫超過戰利金上限的季數', rows.slice(1).filter((r) => r.treasury >= RC.goldCapOfLevel(s.territoryLevel)).length);
    const cross = rows.findIndex((r, i) => i > 0 && r.treasury >= 5000);
    return { rows, flow, notes, errors, minFood, cross, early };
}

(async () => {
    await boot();
    const N = Number(arg('seeds', '24')); const S = Number(arg('seasons', '40')); const file = arg('out', 'temp/cloud-sim-economy.json');
    const only = arg('profile', '');
    const result: any = { seeds: N, seasons: S, profiles: {} };
    for (const p of PROFILES.filter((x) => (only ? only.split(',').includes(x.name) : !x.name.startsWith('新手')))) {
        const runs: Array<Awaited<ReturnType<typeof play>>> = [];
        for (let i = 0; i < N; i += 1) runs.push(await play(p, 20261200 + i, S));
        const avg = (v: number[]): number => Math.round(v.reduce((a, b) => a + b, 0) / v.length);
        const rows = runs[0].rows.map((_, q) => Object.fromEntries(CURS.map((c) => [c, avg(runs.map((r) => r.rows[q][c]))])));
        const range = Object.fromEntries(CURS.map((c) => { const v = runs.map((r) => r.rows[S][c]).sort((a, b) => a - b); return [c, [v[0], v[v.length - 1]]]; }));
        const flow: Flow = {};
        for (const r of runs) for (const [k, v] of Object.entries(r.flow)) for (const [c, x] of Object.entries(v)) { flow[k] ??= {}; (flow[k] as any)[c] = ((flow[k] as any)[c] ?? 0) + (x as number) / N; }
        const merge = (key: 'notes' | 'errors'): Record<string, number> => { const o: Record<string, number> = {}; for (const r of runs) for (const [k, v] of Object.entries(r[key])) o[k] = (o[k] ?? 0) + v / N; return o; };
        const crosses = runs.map((r) => r.cross).filter((x) => x > 0).sort((a, b) => a - b);
        const first = runs.map((r) => r.notes['首次拿不到金的季']).filter((x) => x !== undefined).sort((a, b) => a - b);
        const perSeed = runs.map((r) => (r.notes['勝場拿不到金'] ?? 0) / Math.max(1, r.notes['勝場'] ?? 0));
        const extra = { perSeed, zeroSeeds: first.length, zeroMed: first[Math.floor(first.length / 2)] ?? null, zeroMin: first[0] ?? null, zeroMax: first[first.length - 1] ?? null, minFood: Math.min(...runs.map((r) => r.minFood)), crossN: crosses.length, crossMin: crosses[0] ?? null, crossMed: crosses[Math.floor(crosses.length / 2)] ?? null, crossMax: crosses[crosses.length - 1] ?? null };
        out(`  其他 ${JSON.stringify(extra)}`);
        result.profiles[p.name] = { perRun: runs.map((r) => ({ rows: r.rows, early: r.early })), assume: p, extra, rows, range, flow, notes: merge('notes'), errors: merge('errors') };
        out(`== ${p.name}`);
        for (const q of [0, 1, 2, 4, 8, 12, 20, 28, 36, 40].filter((x) => x <= S)) out(`季${q}\t${CURS.map((c) => `${c}=${rows[q][c]}`).join('\t')}`);
        for (const [k, v] of Object.entries(flow)) out(`  流量 ${k}: ${Object.entries(v).map(([c, x]) => `${c} ${Math.round(x as number)}`).join(', ')}`);
        out(`  備註 ${JSON.stringify(merge('notes'))}`);
        out(`  錯誤 ${JSON.stringify(merge('errors'))}`);
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(result, null, 1));
    process.exit(0);
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
