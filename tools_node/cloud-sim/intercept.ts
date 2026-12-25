/**
 * timeup.ts — 回合上限與時間到判定（四案＋主將還手加跑） × 五兵種純隊互打。只量不改：規則全走遊戲程式，下列幾點由模擬器控制：
 *  - 雙方只出自己的那一種兵（敵方電腦原本有 35% 機率改出剋制兵，這裡鎖住出兵決定）
 *  - --real（照遊戲限制）：玩家照正式出征限制（城市兵源 3000、軍糧 300、騎兵精銳名額 4），每回合最多 3 隊；敵方照正式糧草與出兵公式。升階自動補兵關掉
 *  - 不加 --real（同等糧草）：雙方都用敵方那套糧草（開場 30、每回合 +10、上限 50）與出兵公式 min(3, 1+floor(回合/5)+難度加成)
 *  - 雙方主將相同、不帶奧義與戰法、不出陣；沒有副將；敵將天生虎符關掉
 * 用法（要在固定的遊戲版本上跑）：
 *   node tools_node/cloud-sim/sim.js --script tools_node/cloud-sim/timeup.ts [--n 每格場數] [--workers 4] [--real] [--out 檔]
 */
import { computeSortiePoolMax, getFieldDeployTroopCost } from '../../assets/scripts/core/systems/SortieDeploy';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { boot, generalConfig, readJson, rng, wilson } from './battle-core';
import { EVENT_NAMES, Faction, GAME_CONFIG, TerrainType, TROOP_DEPLOY_COST, TroopType, Weather } from '../../assets/scripts/core/config/Constants';
import { BattleController } from '../../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../../assets/scripts/core/models/GeneralUnit';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { aiDifficultyEntryOf, parseAiDifficultyTable } from '../../assets/scripts/core/systems/AiDifficultyTable';
import { FORTRESS_MAX_HP } from '../../assets/scripts/core/systems/FortressBarView';
import { getAIDeployCount } from '../../assets/scripts/core/systems/AiDeployCount';
import { isBossGuardGeneral } from '../../assets/scripts/core/systems/BossGuardSummon';
import { computeCommandCapacity } from '../../assets/scripts/core/systems/SortieDeploy';
import { STARTER_MILITARY } from '../../assets/scripts/core/systems/MilitaryReserve';
import { DEFAULT_TIME_UP_JUDGEMENT, parseTimeUpJudgementConfig } from '../../assets/scripts/core/systems/TimeUpJudgement';
import { POOL } from './exp-caps';
import { assertOfficialStart, assertOfficialTurn } from './guard';
import { findPikeInterceptor, TROOP_COUNTER_TUNING } from '../../assets/scripts/battle/shared/TroopCounterTactics';

const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k: string): boolean => process.argv.includes(`--${k}`);
const TYPES: Array<[TroopType, string]> = [[TroopType.Cavalry, '騎'], [TroopType.Infantry, '步'], [TroopType.Shield, '盾'], [TroopType.Archer, '弓'], [TroopType.Pikeman, '槍']];
interface Rule { id: string; limit: number; outcome: 'enemy-win' | 'by-damage'; counter?: 'flat' | 'formula' }
const RULES: Rule[] = [{ id: 'now', limit: 30, outcome: 'enemy-win' as const }, { id: 'judge', limit: 30, outcome: 'by-damage' as const }, { id: 'cap40', limit: 40, outcome: 'enemy-win' as const }, { id: 'cap45', limit: 45, outcome: 'enemy-win' as const },
    // 加跑組（遊戲裡沒有的規則，模擬器自己加）：騎兵打主將後，主將還手。flat＝直接扣 武力×20%；formula＝以 武力×20% 當攻擊力走傷害公式（扣騎兵防禦）
    { id: 'cap45flat', limit: 45, outcome: 'enemy-win' as const, counter: 'flat' as const }, { id: 'cap45formula', limit: 45, outcome: 'enemy-win' as const, counter: 'formula' as const }];
const COUNTER_STR_RATIO = 0.2;
/** 一場的結果（玩家方視角）：w 勝負平、t 回合、c 結束原因、v 違規出兵數、dP/dE 雙方出兵數、sk 放招次數 */
interface Game { r: number; a: number; b: number; k: number; w: number; t: number; c: string; v: number; dP: number; dE: number; sk: number; tie: number; fd: number; hit: number; dmg: number; ck: number }

interface Snap { eLost: number; pLost: number; pFront: number; eFront: number; pAvg: number; eAvg: number; pHp: number; eHp: number; cav: number; held: number }
async function play(rule: (typeof RULES)[number], a: number, b: number, k: number, seed: number, judgement: any, entry: any, generals: string[], real: boolean, unlimited: boolean): Promise<any> {
    const svc = services();
    const rand = rng(seed); svc.session.setRandomSource(rand);
    const variant = arg('shield', 'now');
    const ctrl = new BattleController();
    await ctrl.loadData();
    const atk = variant === 'A' ? 35 : variant === 'B' ? 30 : variant === 'D' ? 25 : 0;
    // --inf attack=32,hp=110：只在模擬覆寫步兵數值（雙方都套用）
    const inf = arg('inf', '');
    if (inf) { const sp = (ctrl as any).unitSpawner; sp.setTroopData({ ...sp.troopData, [TroopType.Infantry]: { ...sp.troopData[TroopType.Infantry], ...Object.fromEntries(inf.split(',').map((x) => [x.split('=')[0], Number(x.split('=')[1])])) } }); }
    if (atk) { const sp = (ctrl as any).unitSpawner; sp.setTroopData({ ...sp.troopData, [TroopType.Shield]: { ...sp.troopData[TroopType.Shield], attack: atk } }); }
    let reflects = 0;
    const cfg = { ...generalConfig(generals[k % generals.length]), ultimateSlots: [], tacticSlots: [] };
    const pg = new GeneralUnit({ ...cfg, faction: Faction.Player });
    const eg = new GeneralUnit({ ...cfg, faction: Faction.Enemy });
    const want = [TYPES[a][0], TYPES[b][0]];
    let winner = ''; let cause = ''; let violations = 0; let dP = 0; let dE = 0; let skills = 0; let tie = 0; let hit = 0; let dmg = 0; let ck = 0;
    const onEnd = (p: any): void => { winner = p.result; cause = p.cause ?? ''; const v = p.timeUpVerdict; if (v && Math.abs(v.playerScore - v.enemyScore) < 1e-9) tie = 1; };
    const onSkill = (): void => { skills += 1; };
    svc.event.on(EVENT_NAMES.BattleEnded, onEnd); svc.event.on(EVENT_NAMES.GeneralSkillUsed, onSkill);
    try {
        ctrl.initBattle(pg, eg, undefined, Weather.Clear, undefined, 'normal' as any, entry.difficultyBonus);
        ctrl.configureAiDifficulty(entry);
        // 純化：敵將的天生虎符不配（玩家方沒有虎符）
        (ctrl as any).enemyNativeTally = null;
        if (real) {
            ctrl.configureSortie({ commandCapacity: computeCommandCapacity({ lea: pg.lea, generalRank: 0 }), cityTroops: unlimited ? 1000000 : Number(arg('citycap', String(STARTER_MILITARY.cityTroops))), food: unlimited ? 1000000 : flag('late') ? STARTER_MILITARY.foodCap : STARTER_MILITARY.food });
            if (!flag('late')) (ctrl as any).refillSortiePool = () => 0;
        }
        svc.battle.configureTurnLimit(rule.limit, rule.outcome, { judgement, showLimit: true });
        const c = ctrl as any;
        if (!unlimited && !flag('late') && !arg('citycap', '') && !arg('inf', '')) assertOfficialStart(ctrl, { sortie: real, player: { id: cfg.id, unit: pg }, enemy: { id: cfg.id, unit: eg }, enemyScale: 1 });
        const freeLanes = (depth: number, taken: Set<number>): number[] => Array.from({ length: GAME_CONFIG.GRID_LANES }, (_, i) => i).filter((l) => !ctrl.state.getCell(l, depth)?.occupantId && !c.combatResolver.isCellMovementBlocked(l, depth) && !taken.has(l));
        const pick = (l: number[]): number => l[Math.floor(rand() * l.length)];
        // --epool N：敵方也套用出征軍勢上限（min(帶兵上限, N, 關卡上限)，每隊扣和玩家相同的兵數）
        const epoolArg = Number(arg('epool', '0'));
        let ePool = epoolArg ? computeSortiePoolMax(computeCommandCapacity({ lea: eg.lea, generalRank: 0 }), epoolArg) : Infinity;
        const eCost = epoolArg ? getFieldDeployTroopCost(want[1]) : 0;
        const efield = Number(arg('efield', '0'));
        c.enemyAi.decideDeploy = (_s: unknown, food: number, count: number) => {
            const taken = new Set<number>(); const res: Array<{ type: TroopType; lane: number }> = [];
            let left = food;
            if (efield) count = Math.min(count, efield - [...ctrl.state.units.values()].filter((u: any) => u.faction === Faction.Enemy && !u.isDead() && !u.id.includes('general')).length);
            for (let i = 0; i < count; i += 1) {
                const open = freeLanes(GAME_CONFIG.GRID_DEPTH - 1, taken);
                if (!open.length || left < TROOP_DEPLOY_COST[want[1]] || ePool < eCost) break;
                ePool -= eCost;
                const lane = pick(open); taken.add(lane); left -= TROOP_DEPLOY_COST[want[1]]; res.push({ type: want[1], lane });
            }
            return res;
        };
        if (rule.counter) {
            const resolver = c.combatResolver; const original = resolver.damageEnemyGeneral.bind(resolver);
            resolver.damageEnemyGeneral = (attacker: any, s: any): void => {
                original(attacker, s);
                const side = attacker.faction === Faction.Player ? Faction.Enemy : Faction.Player;
                const general = ctrl.state.getGeneral(side);
                if (attacker.type !== TroopType.Cavalry || attacker.isDead() || !general || general.isDead()) return;
                const power = Math.floor(general.str * COUNTER_STR_RATIO);
                const damage = Math.max(1, rule.counter === 'flat' ? power : Math.floor(s.formula.calculateDamage({
                    attackerAttack: power, defenderDefense: attacker.getEffectiveDefense(), attackerType: attacker.type, defenderType: attacker.type,
                    attackerTerrain: TerrainType.Plain, defenderTerrain: ctrl.state.getCell(attacker.lane, attacker.depth)?.terrain ?? TerrainType.Plain,
                })));
                hit += 1; dmg += damage;
                resolver.applyUnitDamage(attacker, damage, side, { attackerId: `${side}-general`, attackerLane: attacker.lane, attackerDepth: attacker.depth, damageSource: 'counter:general-sim', allowDamageLink: false });
                if (attacker.isDead()) { ck += 1; resolver.onUnitKilled(attacker, null, s); }
            };
        }
        if (variant === 'B' || variant === 'C') {
            const r0 = c.combatResolver; const hit0 = r0.resolveHit.bind(r0);
            r0.resolveHit = (attacker: any, defender: any, sv: any): void => {
                const before = defender.currentHp; hit0(attacker, defender, sv);
                const dealt = before - Math.max(0, defender.currentHp);
                if (defender.type !== TroopType.Shield || attacker.attackRange > 1 || dealt <= 0 || attacker.isDead()) return;
                reflects += 1;
                r0.applyUnitDamage(attacker, Math.max(1, Math.floor(dealt * 0.5)), defender.faction, { attackerId: defender.id, attackerLane: defender.lane, attackerDepth: defender.depth, damageSource: 'shield-reflect', allowDamageLink: false });
                if (attacker.isDead()) r0.onUnitKilled(attacker, null, sv);
            };
        }
        const hits = [0, 0]; const lastHit = [0, 0]; const stops = [0, 0];
        const rs = c.combatResolver; const hitG = rs.damageEnemyGeneral.bind(rs); const hold = rs.resolvePikeIntercept.bind(rs);
        rs.damageEnemyGeneral = (attacker: any, sv: any): void => { const i = attacker.faction === Faction.Player ? 0 : 1; hits[i] += 1; lastHit[i] = svc.battle.getSnapshot().turn; hitG(attacker, sv); };
        rs.resolvePikeIntercept = (pike: any, cav: any, arrived: boolean, sv: any): void => { stops[cav.faction === Faction.Player ? 0 : 1] += 1; hold(pike, cav, arrived, sv); };
        const seen = new Set<string>();
        const audit = (): void => {
            for (const u of ctrl.state.units.values()) {
                if (seen.has(u.id) || u.id.includes('general')) continue;
                seen.add(u.id);
                const side = u.faction === Faction.Player ? 0 : 1;
                if (u.type !== want[side]) violations += 1;
                if (side === 0) dP += 1; else dE += 1;
            }
        };
        // 「同等糧草」組：玩家方照敵方同一套糧草（開場 30、每回合 +10、上限 50），由模擬器記帳
        let playerFood: number = GAME_CONFIG.INITIAL_FOOD;
        let turn = 1;
        for (; turn <= rule.limit + 1 && !winner; turn += 1) {
            const count = real ? GAME_CONFIG.MAX_PLAYER_DEPLOY_PER_TURN : getAIDeployCount({ difficultyBonus: entry.difficultyBonus }, svc.battle.getSnapshot().turn);
            if (!unlimited && !flag('late') && !arg('citycap', '') && !arg('inf', '')) assertOfficialTurn(ctrl);
            const taken = new Set<number>();
            for (let i = 0; i < count; i += 1) {
                const open = freeLanes(0, taken);
                if (!open.length || (!real && playerFood < TROOP_DEPLOY_COST[want[0]])) break;
                const lane = pick(open); taken.add(lane);
                if (ctrl.tryDeployTroop(want[0], lane).ok && !real) playerFood -= TROOP_DEPLOY_COST[want[0]];
            }
            audit();
            if (ctrl.resolvePlayerTurn() !== 'ongoing') break;
            if (winner) break;
            ctrl.resolveEnemyTurn();
            audit();
            if (winner) break;
            if (ctrl.finalizeEnemyTurn() !== 'ongoing') break;
            playerFood = Math.min(playerFood + GAME_CONFIG.FOOD_PER_TURN, GAME_CONFIG.MAX_FOOD);
        }
        const res = winner || c.flowStateMachine.result || 'ongoing';
        const alive: any[] = [...ctrl.state.units.values()].filter((u: any) => !u.id.includes('general') && !u.isDead());
        const P = alive.filter((u) => u.faction === Faction.Player); const E = alive.filter((u) => u.faction === Faction.Enemy);
        const last = GAME_CONFIG.GRID_DEPTH - 1;
        const pp = P.map((u) => u.depth / last); const ep = E.map((u) => (last - u.depth) / last);
        const mean = (v: number[]): number => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0);
        const lost = (g: any): number => 1 - Math.max(0, g.currentHp) / g.maxHp;
        const gp: any = ctrl.state.getGeneral(Faction.Player); const ge: any = ctrl.state.getGeneral(Faction.Enemy);
        const cavSide = a === 0 ? P : b === 0 ? E : []; const foes = a === 0 ? E : P;
        const snap: Snap = { eLost: lost(ge), pLost: lost(gp), pFront: Math.max(0, ...pp), eFront: Math.max(0, ...ep), pAvg: mean(pp), eAvg: mean(ep),
            pHp: P.reduce((t, u) => t + u.currentHp, 0), eHp: E.reduce((t, u) => t + u.currentHp, 0),
            cav: cavSide.length, held: cavSide.filter((u) => findPikeInterceptor(u, foes) !== null).length };
        return { a, b, k, t: Math.min(turn, rule.limit), w: res === 'player-win' ? 1 : 0, c: cause || 'none', snap, hits, lastHit, stops, dP, dE, v: violations, reflects, sAtk: [...ctrl.state.units.values()].find((u: any) => u.type === TroopType.Shield && !u.id.includes('general'))?.attack ?? null };
    } finally {
        svc.event.off(EVENT_NAMES.BattleEnded, onEnd); svc.event.off(EVENT_NAMES.GeneralSkillUsed, onSkill);
    }
}

async function main(): Promise<void> {
    const n = Number(arg('n', '50')); const W = Number(arg('workers', '4')); const seed = Number(arg('seed', '20261226'));
    const out = arg('out', 'temp/intercept.json'); const mode = arg('mode', 'real'); const only = arg('only', '');
    // 只在模擬程序的記憶體裡關掉槍兵攔截：距離改 -1，沒有任何騎兵算在範圍內（拒馬槍陣是另一條規則，不動）
    if (flag('nointercept')) (TROOP_COUNTER_TUNING as { pikeInterceptRange: number }).pikeInterceptRange = -1;
    if (arg('shard', '')) {
        await boot();
        const judgement = parseTimeUpJudgementConfig(readJson('data/time-up-judgement')) ?? DEFAULT_TIME_UP_JUDGEMENT;
        const entry = { ...(aiDifficultyEntryOf(parseAiDifficultyTable(readJson('data/ai-difficulty')).table!, 'normal') as any), canUseUltimate: false, canUseTactics: false };
        const generals = POOL.filter((id) => !isBossGuardGeneral(id, generalConfig(id).name));
        const games: any[] = []; let j = 0;
        for (let a = 0; a < 5; a += 1) for (let b = 0; b < 5; b += 1) {
            if (only === 'shield' ? a !== 2 && b !== 2 : only && !((a === 0 && b === 4) || (a === 4 && b === 0))) continue;
            for (let k = 0; k < n; k += 1, j += 1) {
                if (j % W !== Number(arg('shard', '0'))) continue;
                games.push(await play(RULES[1], a, b, k, seed + k * 25 + a * 5 + b, judgement, entry, generals, mode !== 'equal', mode === 'unlimited'));
            }
        }
        fs.writeFileSync(arg('part', ''), JSON.stringify(games)); process.exit(0);
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const parts = Array.from({ length: W }, (_, i) => `${out}.part${i}`);
    await Promise.all(parts.map((p, i) => new Promise<void>((ok, bad) => {
        spawn(process.execPath, [path.join(__dirname, 'sim.js'), ...process.argv.slice(2), '--shard', String(i), '--part', p], { stdio: ['ignore', 'ignore', 'inherit'] })
            .on('exit', (c) => (c === 0 ? ok() : bad(new Error(`分片 ${i} 失敗`))));
    })));
    const games: any[] = parts.flatMap((p) => { const g = JSON.parse(fs.readFileSync(p, 'utf-8')); fs.unlinkSync(p); return g; });
    fs.writeFileSync(out, JSON.stringify({ n, seed, mode, games }));
    process.stdout.write(`intercept-triggers ${games.reduce((t, g) => t + g.stops[0] + g.stops[1], 0)} games ${games.length} violations ${games.reduce((t, g) => t + g.v, 0)}\n`);
    process.exit(0);
}
main().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
