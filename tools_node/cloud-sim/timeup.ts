/**
 * timeup.ts — 回合上限與時間到判定（四案＋主將還手加跑） × 五兵種純隊互打。只量不改：規則全走遊戲程式，下列幾點由模擬器控制：
 *  - 雙方只出自己的那一種兵（敵方電腦原本有 35% 機率改出剋制兵，這裡鎖住出兵決定）
 *  - --real（照遊戲限制）：玩家照正式出征限制（城市兵源 3000、軍糧 300、騎兵精銳名額 4），每回合最多 3 隊；敵方照正式糧草與出兵公式。升階自動補兵關掉
 *  - 不加 --real（同等糧草）：雙方都用敵方那套糧草（開場 30、每回合 +10、上限 50）與出兵公式 min(3, 1+floor(回合/5)+難度加成)
 *  - 雙方主將相同、不帶奧義與戰法、不出陣；沒有副將；敵將天生虎符關掉
 * 用法（要在固定的遊戲版本上跑）：
 *   node tools_node/cloud-sim/sim.js --script tools_node/cloud-sim/timeup.ts [--n 每格場數] [--workers 4] [--real] [--out 檔]
 */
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

async function play(rule: (typeof RULES)[number], a: number, b: number, k: number, seed: number, judgement: any, entry: any, generals: string[], real: boolean): Promise<Game> {
    const svc = services();
    const rand = rng(seed); svc.session.setRandomSource(rand);
    const ctrl = new BattleController();
    await ctrl.loadData();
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
            ctrl.configureSortie({ commandCapacity: computeCommandCapacity({ lea: pg.lea, generalRank: 0 }), cityTroops: STARTER_MILITARY.cityTroops, food: STARTER_MILITARY.food });
            (ctrl as any).refillSortiePool = () => 0;
        }
        svc.battle.configureTurnLimit(rule.limit, rule.outcome, { judgement, showLimit: true });
        const c = ctrl as any;
        assertOfficialStart(ctrl, { sortie: real, player: { id: cfg.id, unit: pg }, enemy: { id: cfg.id, unit: eg }, enemyScale: 1 });
        const freeLanes = (depth: number, taken: Set<number>): number[] => Array.from({ length: GAME_CONFIG.GRID_LANES }, (_, i) => i).filter((l) => !ctrl.state.getCell(l, depth)?.occupantId && !c.combatResolver.isCellMovementBlocked(l, depth) && !taken.has(l));
        const pick = (l: number[]): number => l[Math.floor(rand() * l.length)];
        c.enemyAi.decideDeploy = (_s: unknown, food: number, count: number) => {
            const taken = new Set<number>(); const res: Array<{ type: TroopType; lane: number }> = [];
            let left = food;
            for (let i = 0; i < count; i += 1) {
                const open = freeLanes(GAME_CONFIG.GRID_DEPTH - 1, taken);
                if (!open.length || left < TROOP_DEPLOY_COST[want[1]]) break;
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
            assertOfficialTurn(ctrl);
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
        return { r: RULES.indexOf(rule), a, b, k, w: res === 'player-win' ? 1 : res === 'enemy-win' ? 0 : res === 'draw' ? 0.5 : -1, t: Math.min(svc.battle.getSnapshot().turn, rule.limit), c: cause || 'none', v: violations, dP, dE, sk: skills, tie, hit, dmg, ck, fd: ctrl.state.playerFortressHp < FORTRESS_MAX_HP || ctrl.state.enemyFortressHp < FORTRESS_MAX_HP ? 1 : 0 };
    } finally {
        svc.event.off(EVENT_NAMES.BattleEnded, onEnd); svc.event.off(EVENT_NAMES.GeneralSkillUsed, onSkill);
    }
}

async function main(): Promise<void> {
    const n = Number(arg('n', '50')); const W = Number(arg('workers', '4')); const seed = Number(arg('seed', '20261226'));
    const out = arg('out', 'temp/timeup.json'); const real = flag('real');
    if (arg('shard', '')) {
        await boot();
        const judgement = parseTimeUpJudgementConfig(readJson('data/time-up-judgement')) ?? DEFAULT_TIME_UP_JUDGEMENT;
        const entry = { ...(aiDifficultyEntryOf(parseAiDifficultyTable(readJson('data/ai-difficulty')).table!, 'normal') as any), canUseUltimate: false, canUseTactics: false };
        const generals = POOL.filter((id) => !isBossGuardGeneral(id, generalConfig(id).name));
        const games: Game[] = []; let j = 0;
        for (const rule of RULES) for (let a = 0; a < 5; a += 1) for (let b = 0; b < 5; b += 1) for (let k = 0; k < n; k += 1, j += 1) {
            if (j % W !== Number(arg('shard', '0'))) continue;
            // 三案用同一顆種子，可逐場對照
            games.push(await play(rule, a, b, k, seed + k * 25 + a * 5 + b, judgement, entry, generals, real));
        }
        fs.writeFileSync(arg('part', ''), JSON.stringify(games)); process.exit(0);
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const parts = Array.from({ length: W }, (_, i) => `${out}.part${i}`);
    await Promise.all(parts.map((p, i) => new Promise<void>((ok, bad) => {
        spawn(process.execPath, [path.join(__dirname, 'sim.js'), ...process.argv.slice(2), '--shard', String(i), '--part', p], { stdio: ['ignore', 'ignore', 'inherit'] })
            .on('exit', (c) => (c === 0 ? ok() : bad(new Error(`分片 ${i} 失敗`))));
    })));
    const games: Game[] = parts.flatMap((p) => { const g = JSON.parse(fs.readFileSync(p, 'utf-8')); fs.unlinkSync(p); return g; });
    const rate = (w: number, m: number): number[] => { const [lo, hi] = wilson(w, m); return [w / m, lo, hi]; };
    const table: any[] = [];
    for (let r = 0; r < RULES.length; r += 1) for (let a = 0; a < 5; a += 1) for (let b = 0; b < 5; b += 1) {
        // asPlayer：a 是玩家方。swapped：a 一半當玩家、一半當敵方（各 n/2，同一批 k）
        const asP = games.filter((g) => g.r === r && g.a === a && g.b === b);
        const asE = games.filter((g) => g.r === r && g.a === b && g.b === a);
        const half = Math.floor(n / 2);
        const mix = [...asP.filter((g) => g.k < half).map((g) => ({ ...g, aw: g.w, asA: 'P' })), ...asE.filter((g) => g.k >= half).map((g) => ({ ...g, aw: 1 - g.w, asA: 'E' }))];
        const sum = (l: any[], f: (g: any) => number): number => l.reduce((s, g) => s + f(g), 0);
        const m = mix.length;
        // 「A 打倒對方主將」：以主將倒下結束且 A 獲勝
        const killA = sum(mix, (g) => (g.c === 'general' && g.aw === 1 ? 1 : 0));
        table.push({
            rule: RULES[r].id, a: TYPES[a][1], b: TYPES[b][1], n: m,
            win: rate(sum(mix, (g) => g.aw), m), turns: sum(mix, (g) => g.t) / m,
            kill: rate(killA, m), killTurn: sum(mix, (g) => (g.c === 'general' && g.aw === 1 ? g.t : 0)) / Math.max(1, killA), anyKill: sum(mix, (g) => (g.c === 'general' ? 1 : 0)) / m,
            fortress: sum(mix, (g) => (g.c === 'fortress' ? 1 : 0)) / m, timeUp: rate(sum(mix, (g) => (g.c === 'time-up' ? 1 : 0)), m),
            player: { n: asP.length, win: rate(sum(asP, (g) => g.w), asP.length), turns: sum(asP, (g) => g.t) / asP.length, kill: sum(asP, (g) => (g.c === 'general' && g.w === 1 ? 1 : 0)) / asP.length, timeUp: sum(asP, (g) => (g.c === 'time-up' ? 1 : 0)) / asP.length, killTurn: sum(asP, (g) => (g.c === 'general' && g.w === 1 ? g.t : 0)) / Math.max(1, sum(asP, (g) => (g.c === 'general' && g.w === 1 ? 1 : 0))) },
        });
    }
    const sumR = (id: string, f: (g: Game) => number): number => games.filter((g) => RULES[g.r].id === id).reduce((t, g) => t + f(g), 0);
    const counters = Object.fromEntries(RULES.filter((x) => x.counter).map((x) => [x.id, { hits: sumR(x.id, (g) => g.hit), damage: sumR(x.id, (g) => g.dmg), killed: sumR(x.id, (g) => g.ck) }]));
    const check = { counters, ties: games.filter((g) => RULES[g.r].id === 'judge' && g.tie).length, judged: games.filter((g) => RULES[g.r].id === 'judge' && g.c === 'time-up').length, fortressHit: games.reduce((t, g) => t + g.fd, 0), games: games.length, violations: games.reduce((s, g) => s + g.v, 0), unfinished: games.filter((g) => g.w < 0).length, skills: games.reduce((s, g) => s + g.sk, 0), deployPlayer: games.reduce((s, g) => s + g.dP, 0), deployEnemy: games.reduce((s, g) => s + g.dE, 0), causes: games.reduce((o: Record<string, number>, g) => { o[g.c] = (o[g.c] ?? 0) + 1; return o; }, {}) };
    fs.writeFileSync(out, JSON.stringify({ n, seed, real, check, table }));
    process.stdout.write(`${JSON.stringify(check)}\n`);
    for (const t of table.filter((x) => x.a === x.b || (x.a === '騎'))) process.stdout.write(`${t.rule} ${t.a}對${t.b} 勝${(t.win[0] * 100).toFixed(1)} 回合${t.turns.toFixed(1)} 斬將${(t.kill[0] * 100).toFixed(0)}/${(t.anyKill * 100).toFixed(0)} 城寨${(t.fortress * 100).toFixed(0)} 時間到${(t.timeUp[0] * 100).toFixed(0)}｜玩家方 勝${(t.player.win[0] * 100).toFixed(1)} 時間到${(t.player.timeUp * 100).toFixed(0)}\n`);
    process.exit(0);
}
main().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
