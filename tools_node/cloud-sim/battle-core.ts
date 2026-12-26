/**
 * battle-core.ts — 雲端模擬室共用：不開畫面，用遊戲正式的 BattleController 跑整場戰鬥。
 *
 * 只量不改：傷害、奧義、戰法、副將、虎符、敵方電腦全部走遊戲程式；
 * 「總上限」試算用執行期包裝（installCaps），不改任何遊戲檔案。
 * 玩家操作是固定腳本（見 playTurn），不是真人。
 */
import { BASIC_DEPLOY_FOOD_COST, BASIC_UNIT_TROOP_COST } from '../../assets/scripts/core/systems/BasicTroopRules';
import * as fs from 'fs';
import * as path from 'path';
import { EVENT_NAMES, Faction, TerrainType, TroopType, Weather } from '../../assets/scripts/core/config/Constants';
import { BattleController } from '../../assets/scripts/battle/controllers/BattleController';
import { buildUltimateSkills, loadBattleSkillMetadata } from '../../assets/scripts/battle/views/BattleSceneLoader';
import { resolveBattleSkillTargetMode } from '../../assets/scripts/core/systems/BattleSkillProfiles';
import { BattleSkillDamageResolver } from '../../assets/scripts/battle/skills/BattleSkillDamageResolver';
import { BattleCombatResolver } from '../../assets/scripts/battle/runtime/BattleCombatResolver';
import { FormulaSystem, type DamageContext } from '../../assets/scripts/core/systems/FormulaSystem';
import { TERRAIN_ATTACK_MOD, TERRAIN_DEFENSE_MOD, GAME_CONFIG } from '../../assets/scripts/core/config/Constants';
import { GeneralUnit, type GeneralConfig } from '../../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../../assets/scripts/core/models/TroopUnit';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { aiDifficultyEntryOf, parseAiDifficultyTable } from '../../assets/scripts/core/systems/AiDifficultyTable';
import { shouldAutoAcceptDuel } from '../../assets/scripts/core/systems/DuelOddsEstimate';
import { computeCommandCapacity } from '../../assets/scripts/core/systems/SortieDeploy';
import { assertOfficialStart, assertOfficialTurn } from './guard';
import { STARTER_MILITARY } from '../../assets/scripts/core/systems/MilitaryReserve';
import { BattleSkillTargetMode, SkillSourceType } from '../../assets/scripts/shared/SkillRuntimeContract';

export const ROOT = path.join(__dirname, '..', '..');
export const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', `${rel}.json`), 'utf-8'));

/** mulberry32：每場用自己的種子，結果可重跑 */
export function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

let generals: Map<string, GeneralConfig>;
let diffTable: any;
let encounters: any[];
const jsonCache = new Map<string, unknown>();

export async function boot(): Promise<void> {
    const mute = (): void => undefined;
    if (!process.env.SIM_LOG) { console.log = mute; console.warn = mute; console.info = mute; console.debug = mute; console.error = mute; }
    services().initialize();
    (services().resource as any).loadJson = (p: string) => {
        if (!jsonCache.has(p)) {
            try { jsonCache.set(p, readJson(p)); } catch (e) { return Promise.reject(e); }
        }
        return Promise.resolve(jsonCache.get(p));
    };
    await loadBattleSkillMetadata();
    await services().loadSkills();
    generals = new Map((readJson('data/generals') as GeneralConfig[]).map((g) => [g.id, g]));
    diffTable = parseAiDifficultyTable(readJson('data/ai-difficulty')).table;
    encounters = readJson('data/encounters').encounters;
}

export const out = (s: string): void => { process.stdout.write(`${s}\n`); };
export function generalConfig(id: string): GeneralConfig {
    const g = generals.get(id);
    if (!g) throw new Error(`找不到武將 ${id}`);
    return g;
}
export function allGenerals(): GeneralConfig[] { return Array.from(generals.values()); }

export interface TallySpec { templateId: string; type: TroopType; quality: string; star: number; infusion: number }

export interface BattleSpec {
    seed: number;
    player: string;
    enemy: string;
    /** 玩家出兵循環；沒虎符時照這個順序 */
    troops: readonly TroopType[];
    /** 虎符手牌：先出虎符（循環），兵力不夠才改派一般兵 */
    tallies?: readonly TallySpec[];
    /** 主將帶哪一招奧義：指定 id；null＝不放奧義；undefined＝照武將資料 */
    playerUlt?: string | null;
    /** 時間到看戰果（事後可換算成算輸）；late＝軍糧上限＋升階補兵；patch＝套用哪一招的改法 */
    judge?: boolean; late?: boolean; patch?: string; fire?: boolean;
    /** 主線關卡 id：地形、天氣、戰法場景、開場敵陣、時限、敵方戰力匹配照正式開戰流程 */
    encounter?: string;
    enemyUlt?: string | null;
    /** 副將：武將 id 與指定奧義 */
    staff?: { id: string; ult?: string | null } | null;
    logistics?: { id: string; ult?: string | null } | null;
    /** 不看性格、統一時機：early＝第 1 回合起、turn3＝第 3 回合起（量組合上限用）；不給＝照遊戲的性格時機 */
    deputyTiming?: 'early' | 'turn3';
    /** false＝副將只放奧義、不放戰法（單獨量奧義用） */
    deputyTactics?: boolean;
    /** 副將與主將是否放戰法（預設 true） */
    tactics?: boolean;
    /** 關卡地形編號（encounters.json）；-1＝全平地 */
    terrain?: number;
    difficulty?: 'easy' | 'normal' | 'hard' | 'nightmare' | 'hell';
    /** 敵方難度的武統智倍率另外指定（不給就照難度表） */
    enemyStatScale?: number;
    /** true＝上面的倍率不套到敵將統率（主將防禦＝統率×係數，加倍後部隊很難打穿） */
    keepEnemyLea?: boolean;
    enemyTroops?: readonly TroopType[];
    /** 我方部隊基礎攻擊加成（收藏庫試算），key＝兵種 */
    troopAttackBonus?: Partial<Record<string, number>>;
    cityTroops?: number;
    /** 戰場規格 1226：A＝出兵成本與每回合 5 支；B＝統率倍率與士氣；mode＝玩家出兵法；hard＝敵方軍糧（出兵量）加倍 */
    econ?: boolean; lead?: boolean; rush?: boolean; dfix?: string; real?: { deployCost: boolean; leadStats: boolean }; share?: number; clash?: number; force?: number; keep?: number; after?: number; press?: number; pressN?: number; dlim?: number; tune?: string; noGen?: boolean; manual?: 'plain' | 'tally' | 'late'; early?: boolean; buff?: string; mode?: 'mix' | 'fill' | 'militia' | 'auto' | 'combo'; hard?: boolean;
    /** 補償選項（只在模擬）：food15＝敵每回合軍糧 10→15；init45＝敵起始軍糧 30→45；limit4＝玩家每回合上限 4 */
    comp?: string;
    /** 調法試算：lock＝第幾回合起主將才能出陣；pen＝第 1～3 回合出陣者生命只剩七成 */
    lock?: number; pen?: boolean;
}

export interface BattleOutcome {
    result: string; turns: number; cause: string; sortieTurn?: number; dP?: number; dE?: number; dInit?: number;
    playerUltTurn: number; deputyUlts: number;
    playerHp: number; enemyHp: number;
    ults?: number; alive?: number; blocked?: number; militia?: number;
}

/** 補上指定奧義的武將設定：只留一格、視為已解鎖 */
function withUlt(cfg: GeneralConfig, ult: string | null | undefined): GeneralConfig {
    if (ult === undefined) return { ...cfg };
    if (ult === null) return { ...cfg, ultimateSlots: [] };
    return { ...cfg, ultimateSlots: [{ slot: Number(/-(\d)$/.exec(ult)?.[1] ?? 1), ultimateId: ult, unlockReincarnation: 1, isUnlocked: true }] as any };
}

const TERRAIN_ROWS = (i: number): any => (i < 0 ? undefined : encounters[i]?.terrain);

// ── 倍率量測與總上限（執行期包裝，不改遊戲檔） ─────────────────────────────
export interface CapSetting { attack: number; defense: number; noTileAttack?: boolean }
/** noTileAttack＝踩格「攻擊 ×N」不生效（找倍率來源的對照組） */
export const caps: CapSetting = { attack: Infinity, defense: Infinity, noTileAttack: false };
/** 每次部隊攻擊的「加成總倍率」紀錄（不含兵種相剋） */
export const multLog: { attack: number[]; defense: number[]; on: boolean; capped: number; total: number } = { attack: [], defense: [], on: false, capped: 0, total: 0 };
let lastAtk: TroopUnit | null = null;
let lastDef: TroopUnit | null = null;
let lastRatio = 1;
let onGeneral = false;
let rawAttack = false;

export function installCaps(): void {
    // 出手取攻擊時記住原值；管線外直接用攻擊力扣血的少數招式（穿陣、反噬等）也會吃到上限
    const atk = TroopUnit.prototype.getEffectiveAttack;
    TroopUnit.prototype.getEffectiveAttack = function patched(this: TroopUnit): number {
        const v = atk.call(this);
        if (rawAttack) return v;
        lastAtk = this;
        const capped = this.attack > 0 ? Math.min(v, this.attack * caps.attack) : v;
        lastRatio = capped > 0 ? v / capped : 1;
        return capped;
    };
    // 踩到「攻擊 ×N」格子時，累加的是未封頂的原值，封頂只在出手時算
    for (const name of ['applyAttackMultiply', 'applyAttackDivide'] as const) {
        const fn = TroopUnit.prototype[name];
        TroopUnit.prototype[name] = function patched(this: TroopUnit, f: number): number {
            if (caps.noTileAttack && name === 'applyAttackMultiply') return 0;
            rawAttack = true;
            try { return fn.call(this, f); } finally { rawAttack = false; }
        };
    }
    const def = TroopUnit.prototype.getEffectiveDefense;
    TroopUnit.prototype.getEffectiveDefense = function patched(this: TroopUnit): number { lastDef = this; return def.call(this); };
    const skill = BattleSkillDamageResolver.prototype.resolveDamage;
    BattleSkillDamageResolver.prototype.resolveDamage = function patched(this: BattleSkillDamageResolver, ...a: any[]): number {
        lastAtk = null; lastDef = null;
        return (skill as any).apply(this, a);
    } as any;
    const gp = (BattleCombatResolver.prototype as any).generalPipelineDamage;
    (BattleCombatResolver.prototype as any).generalPipelineDamage = function patched(...a: any[]): unknown {
        onGeneral = true; lastDef = null;
        try { return gp.apply(this, a); } finally { onGeneral = false; }
    };
    const calc = FormulaSystem.prototype.calculateDamage;
    FormulaSystem.prototype.calculateDamage = function patched(this: FormulaSystem, ctx: DamageContext): number {
        const A = lastAtk; const D = lastDef; lastAtk = null; lastDef = null;
        let next = ctx;
        if (A && A.attack > 0) {
            // 打主將固定多乘的 1.5 是傷害校準，不算加成
            const base = A.attack * (onGeneral ? GAME_CONFIG.generalDamageMultiplier : 1);
            const m = lastRatio * ctx.attackerAttack * (1 + (TERRAIN_ATTACK_MOD[ctx.attackerTerrain] || 0)) * (1 + (ctx.attackBonus || 0)) * (ctx.attackerAptitudeMultiplier ?? 1) / base;
            multLog.total += 1;
            if (multLog.on) multLog.attack.push(m);
            if (m > caps.attack) { multLog.capped += 1; next = { ...next, attackerAttack: ctx.attackerAttack * lastRatio * caps.attack / m }; }
        }
        if (D && D.defense > 0) {
            const m = ctx.defenderDefense * (1 + (TERRAIN_DEFENSE_MOD[ctx.defenderTerrain] || 0)) * (1 + (ctx.defenseBonus || 0)) * (ctx.defenderAptitudeMultiplier ?? 1) / D.defense;
            if (multLog.on && A) multLog.defense.push(m);
            if (m > caps.defense) next = { ...next, defenderDefense: ctx.defenderDefense * caps.defense / m };
        }
        // 收藏庫加成自成一層：基礎攻擊 ×b 直接加在所有倍率算完之後，不被地形、百分比加成、適性、相剋放大
        const flat = (A as any)?.simFlatBonus as number | undefined;
        if (A && flat) {
            const rest = (1 + (TERRAIN_ATTACK_MOD[next.attackerTerrain] || 0)) * (1 + (next.attackBonus || 0)) * (next.attackerAptitudeMultiplier ?? 1);
            next = { ...next, attackerAttack: next.attackerAttack + A.attack * flat * (onGeneral ? GAME_CONFIG.generalDamageMultiplier : 1) / rest };
        }
        return calc.call(this, next);
    };
}

// ── 單場 ────────────────────────────────────────────────────────────────
import { PATCHES } from './ult-patch';
import { DEFAULT_TIME_UP_JUDGEMENT, parseTimeUpJudgementConfig } from '../../assets/scripts/core/systems/TimeUpJudgement';

import { playerPowerOfGeneral, loadEnemyScale, createGeneral } from '../../assets/scripts/battle/views/BattleSceneLoader';
import { siegeDefenderOf, resolveDefenseTurnLimit } from '../../assets/scripts/core/systems/DefenseBattle';
import { computeSortiePoolMax, getFieldDeployTroopCost, scenePresetIdOf, getTacticTpCost } from '../../assets/scripts/core/systems/SortieDeploy';

/** 模擬敵計發作次數（檢查用） */
export const fireHits = { n: 0 };
import { applyGeneralSortieBoost, removeGeneralSortieBoost } from '../../assets/scripts/battle/shared/GeneralSortieBoost';
import { igniteUnit } from '../../assets/scripts/battle/runtime/BurnIgnite';

const Sortie = require('../../assets/scripts/core/systems/SortieDeploy');
// 虎符加強案 hitN：虎符部隊每次攻擊多打 N 下（沿用連射類被動的算法）
const TallyPassive = require('../../assets/scripts/battle/shared/TallyPassive');
{ const Passive = require('../../assets/scripts/battle/shared/TallyPassive'); const orig = Passive.extraAttackHitsOf; Object.defineProperty(Passive, 'extraAttackHitsOf', { value: (u: any, ...x: any[]): number => { if (u.simExtraHits && process.env.HITLOG) process.stderr.write('H'); return orig(u, ...x) + (u.simExtraHits ?? 0); }, configurable: true }); }
const Morale = require('../../assets/scripts/battle/shared/Morale');
const ORIG = {
    troop: { ...Sortie.UNIT_TROOP_COST }, food: { ...Sortie.BASE_DEPLOY_FOOD_COST }, mt: Sortie.MILITIA_TROOP_COST, mf: Sortie.MILITIA_FOOD_COST,
    per: GAME_CONFIG.MAX_PLAYER_DEPLOY_PER_TURN, init: GAME_CONFIG.INITIAL_FOOD, turn: GAME_CONFIG.FOOD_PER_TURN, max: GAME_CONFIG.MAX_FOOD,
};
/** 規格表「改成」欄：[兵, 糧] */
const NEW_COST: Record<string, [number, number]> = { INFANTRY: [200, 4], ARCHER: [250, 5], PIKE: [250, 5], SHIELD: [300, 6], MEDIC: [200, 5], CAVALRY: [500, 8], NAVY: [500, 9], SIEGE: [700, 14] };
function applyRules(spec: BattleSpec): void {
    for (const k of Object.keys(ORIG.troop)) {
        (Sortie.UNIT_TROOP_COST as any)[k] = spec.econ ? NEW_COST[k][0] : ORIG.troop[k];
        (Sortie.BASE_DEPLOY_FOOD_COST as any)[k] = spec.econ ? NEW_COST[k][1] : ORIG.food[k];
    }
    Sortie.MILITIA_TROOP_COST = spec.econ ? 1 : ORIG.mt; Sortie.MILITIA_FOOD_COST = spec.econ ? 1 : ORIG.mf;
    const g = GAME_CONFIG as any;
    g.MAX_PLAYER_DEPLOY_PER_TURN = spec.econ ? 5 : ORIG.per;
    const k = spec.hard ? 2 : 1; g.INITIAL_FOOD = ORIG.init * k; g.FOOD_PER_TURN = ORIG.turn * k; g.MAX_FOOD = ORIG.max * k;
    if (spec.comp === 'food15') g.FOOD_PER_TURN = 15 * k;
    if (spec.comp === 'init45') g.INITIAL_FOOD = 45 * k;
    if (spec.comp === 'limit4') g.MAX_PLAYER_DEPLOY_PER_TURN = 4;
}

// 出兵成本試算（只在模擬）：TC＝城兵成本倍率、FC＝糧成本倍率
for (const [env, table] of [['TC', BASIC_UNIT_TROOP_COST], ['FC', BASIC_DEPLOY_FOOD_COST]] as const) {
    const m = Number(process.env[env] ?? 1);
    if (m !== 1) for (const k of Object.keys(table).filter((x) => !process.env.TCT || process.env.TCT.split(',').includes(x))) (table as any)[k] = Math.round((table as any)[k] * m);
}

// 虎符：SSR／UR 出場費改與 SR 同價（只在模擬，TSR=1）
if (process.env.TSR === '1') { (Sortie.TALLY_TROOP_COST as any).SSR = Sortie.TALLY_TROOP_COST.SR; (Sortie.TALLY_TROOP_COST as any).UR = Sortie.TALLY_TROOP_COST.SR; }

export async function runBattle(spec: BattleSpec): Promise<BattleOutcome> {
    applyRules(spec);
    const svc = services();
    svc.session.setRandomSource(rng(spec.seed));
    const ctrl = new BattleController();
    const infoByUid = new Map((spec.tallies ?? []).map((t, i) => [`sim-${i}`, { star: t.star, templateId: t.templateId, sourceTemplateId: t.templateId, infusionLevel: t.infusion }]));
    ctrl.tallyInfoOf = (uid) => infoByUid.get(uid) ?? null;
    await ctrl.loadData();
    const entry = aiDifficultyEntryOf(diffTable, spec.difficulty ?? 'normal') as any;
    const scale = spec.enemyStatScale ?? entry.statScale;
    const pg = new GeneralUnit({ ...withUlt(generalConfig(spec.player), spec.playerUlt), faction: Faction.Player });
    const eCfg = withUlt(generalConfig(spec.enemy), spec.enemyUlt);
        const stage: any = spec.encounter ? (readJson('data/encounters') as any).encounters.find((e: any) => e.id === spec.encounter) : null;
    const stageScale = scale;
        const k = (v: number | undefined): number => Math.floor((v ?? 0) * stageScale);
    // 主線關卡的敵將直接走正式建將（難度×章節×年齡、AI 路線與出兵偏好）
    const official = stage ? await loadEnemyScale(spec.encounter!, (spec.difficulty ?? 'normal') as any, undefined, playerPowerOfGeneral(pg), spec.enemy) : undefined;
    if (stage && !official) throw new Error('loadEnemyScale 失敗');
        // tune：關卡數值試算（只改模擬）。dN＝拿掉第 N 支開場伏兵；hNN＝敵主將血量 NN%；sNN＝敵方整體強度 NN%
        if (official && spec.tune) { const m = /s(\d+)/.exec(spec.tune); if (m) (official as any).difficulty = { ...official.difficulty, statScale: official.difficulty.statScale * Number(m[1]) / 100 }; }
    const eg = official ? await createGeneral(spec.enemy, Faction.Enemy, official) : new GeneralUnit({ ...eCfg, str: k(eCfg.str), int: k(eCfg.int), lea: spec.keepEnemyLea ? eCfg.lea : k(eCfg.lea), luk: k(eCfg.luk), faction: Faction.Enemy });
    let ended = ''; let cause = '';
    const restore = spec.patch ? PATCHES[spec.patch]() : null;
    const onEnd = (p: any): void => { ended = p.result; cause = p.cause ?? ''; };
    svc.event.on(EVENT_NAMES.BattleEnded, onEnd);
    try {
        // SIMTROOP='shield.attack=25,infantry.attack=30'：只在模擬覆寫兵種數值（雙方都套用）
        for (const item of (process.env.SIMTROOP ?? '').split(',').filter(Boolean)) {
            const [path, v] = item.split('='); const [t, key] = path.split('.');
            const sp = (ctrl as any).unitSpawner;
            if (!sp.troopData[t]) throw new Error(`SIMTROOP 兵種不存在：${t}`);
            sp.setTroopData({ ...sp.troopData, [t]: { ...sp.troopData[t], [key]: Number(v) } });
        }
        // EBUFF=1.2：只把敵方部隊的攻擊與生命乘上倍率（粗估補強用）
        const ebuff = Number(process.env.EBUFF ?? 1);
        if (ebuff !== 1) {
            const sp = (ctrl as any).unitSpawner; const spawn = sp.spawnUnit.bind(sp);
            sp.spawnUnit = (...args: any[]): any => { const u = spawn(...args); if (args[1] === Faction.Enemy) { u.attack = Math.round(u.attack * ebuff); u.maxHp = Math.round(u.maxHp * ebuff); u.currentHp = u.maxHp; } return u; };
        }
        // EPOOL：敵方出征軍勢上限；EFIELD：敵方場上部隊上限；EINIT=1：開場布陣也算進兩項
        const epool = Number(process.env.EPOOL ?? 0); const efield = Number(process.env.EFIELD ?? 0); const einit = process.env.EINIT === '1';
        const initIds = new Set<string>(); let left = Infinity;
        if (epool || efield) {
            const ai = (ctrl as any).enemyAi; const decide = ai.decideDeploy.bind(ai);
            if (epool) left = computeSortiePoolMax(computeCommandCapacity({ lea: eg.lea, generalRank: 0 }), epool);
            ai.decideDeploy = (...args: any[]): any[] => {
                let room = efield ? efield - [...ctrl.state.units.values()].filter((u: any) => u.faction === Faction.Enemy && !u.isDead() && !u.id.includes('general') && (einit || !initIds.has(u.id))).length : Infinity;
                return decide(...args).filter((d: any) => { const cost = getFieldDeployTroopCost(d.type); if (left < cost || room < 1) return false; left -= cost; room -= 1; return true; });
            };
        }
        // B：小兵攻防血 × 統率倍率（0.85～1.15），主將武力>87／智力>88 各給士氣下限 +10；雙方都吃
        if (spec.lead) {
            const sp = (ctrl as any).unitSpawner; const spawn = sp.spawnUnit.bind(sp);
            sp.spawnUnit = (...args: any[]): any => {
                const u = spawn(...args); const g: any = ctrl.state.getGeneral(args[1]);
                if (g) {
                    const m = Math.max(0.85, Math.min(1.15, 1 + (g.lea - 70) * 0.005));
                    // 主將出陣後才派的兵，spawnUnit 裡已用未加成的攻擊算好出陣加倍：先拿掉、乘完倍率再套
                    const boosted = u.generalSortieAttackBoost > 0; if (boosted) removeGeneralSortieBoost(u);
                    u.attack = Math.round(u.attack * m); if (boosted) applyGeneralSortieBoost(u); u.defense = Math.round(u.defense * m); u.maxHp = Math.round(u.maxHp * m); u.currentHp = Math.round(u.currentHp * m);
                    const floor = (g.str > 87 ? 10 : 0) + (g.int > 88 ? 10 : 0);
                    if (floor) Morale.applyMoraleFloor(u, floor);
                }
                return u;
            };
        }
        // rush：主將能出陣就出（不等代打的「折損過半或快輸」）；用來分開看出陣時機的影響
        if (spec.rush) (ctrl as any).delegateSortieConfig = { ...(ctrl as any).delegateSortieConfig, enabled: false };
        let militia = 0; let ults = 0; let aliveSum = 0; let aliveN = 0; let blocked = 0;
        const deployed = { p: 0, e: 0, init: 0 };
        { const sp = (ctrl as any).unitSpawner; const spawn = sp.spawnUnit.bind(sp); sp.spawnUnit = (...args: any[]): any => { if (args[1] === Faction.Enemy) deployed.e += 1; else deployed.p += 1; return spawn(...args); }; }
        if (stage) ctrl.configureSiegeDefender(siegeDefenderOf(stage.battleKind));
        ctrl.initBattle(pg, eg, stage ? stage.terrain : TERRAIN_ROWS(spec.terrain ?? -1), stage ? stage.weather : Weather.Clear, stage ? stage.battleTactic : undefined, (spec.difficulty ?? 'normal') as any, entry.difficultyBonus);
        ctrl.configureAiDifficulty(official ? official.difficulty : entry);
        // real：用遊戲自己的基本兵種規則（不覆寫）
        if (spec.real) (ctrl as any).applyBasicTroopRules(spec.real);
        // spec.fire：敵方「火攻」（沒識破才發作）。第一次接戰時點燃我方場上部隊並掛 3 回合減益；
        // 數值照 cloud-B 的 fixed-tactic-sim（強度 0.85），遊戲本身還沒有敵計，這是模擬覆寫。
        if (spec.fire) {
            const resolver = (ctrl as any).combatResolver; const orig = resolver.resolveCombat.bind(resolver); let lit = false;
            resolver.resolveCombat = (a: any, d: any, sv: any): void => {
                if (!lit) {
                    lit = true; fireHits.n += 1; const k = 0.85;
                    for (const u of Array.from(ctrl.state.units.values() as Iterable<any>)) if (u.faction === Faction.Player && !u.isDead() && process.env.FM !== 'debuff') igniteUnit(ctrl.state, u);
                    if (process.env.FM !== 'burn') ctrl.state.setMassDebuff(Faction.Player, { turnsLeft: 3, accuracyPenalty: 0, critPenalty: 0, attackMultiplier: 1, damageTakenMultiplier: Math.min(1.7, 1 + 0.15 * k), dotPct: Math.min(0.15, 0.1 * k) });
                }
                orig(a, d, sv);
            };
        }
        if (spec.enemyTroops) ctrl.overrideEnemyDeployTroops(spec.enemyTroops);
        ctrl.configureSortie({
            commandCapacity: computeCommandCapacity({ lea: pg.lea, generalRank: 0 }),
            cityTroops: spec.cityTroops ?? STARTER_MILITARY.cityTroops, food: spec.late ? STARTER_MILITARY.foodCap : STARTER_MILITARY.food,
            ...(stage ? { scenePresetId: scenePresetIdOf(stage.battleKind) } : {}),
        });
        if (spec.judge) svc.battle.configureTurnLimit(30, 'by-damage', { judgement: parseTimeUpJudgementConfig(readJson('data/time-up-judgement')) ?? DEFAULT_TIME_UP_JUDGEMENT, showLimit: true });
        if (stage) {
            const hp = /h(\d+)/.exec(spec.tune ?? ''); if (hp) { const v = Math.round(eg.maxHp * Number(hp[1]) / 100); (eg as any).maxHp = v; eg.currentHp = v; }
            const drop = [...(spec.tune ?? '').matchAll(/d(\d+)/g)].flatMap((x) => [...x[1]].map(Number));
            const first = ctrl.applyEnemyInitialDeployment(stage.enemyInitialDeployment.filter((_: unknown, i: number) => !drop.includes(i)));
            deployed.init = first.length; deployed.e -= first.length;
            for (const u of first) { initIds.add(u.id); if (einit) left -= getFieldDeployTroopCost(u.type); }
            await ctrl.loadTimeUpJudgement();
            const lim = resolveDefenseTurnLimit(stage, ctrl.defenseBattle);
            ctrl.configureEncounterTurnLimit(lim.turnLimit, lim.timeUpRule);
            ctrl.applyDefenseFortress();
        }
        if (!spec.late && !stage && !(spec.cityTroops! > 3000)) assertOfficialStart(ctrl, { sortie: true, player: { id: spec.player, unit: pg }, enemy: { id: spec.enemy, unit: eg }, enemyScale: scale, keepEnemyLea: spec.keepEnemyLea });
        const dep = (d: BattleSpec['staff']): any => (d ? withUlt(generalConfig(d.id), d.ult) : null);
        const staff = dep(spec.staff); const logistics = dep(spec.logistics);
        const useTactics = spec.tactics !== false;
        if (useTactics) {
            ctrl.configureSupportActiveSkills({ strategist: pg.tacticSlots, ...(spec.deputyTactics === false ? {} : { staff: staff?.tacticSlots, logistics: logistics?.tacticSlots }) }, undefined, {
                strategist: { id: pg.id, name: pg.name }, staff: staff ? { id: staff.id, name: staff.name } : null, logistics: logistics ? { id: logistics.id, name: logistics.name } : null,
            });
        }
        let deputyUlts = 0; let playerUltTurn = 0; let turn = 1; let sortieTurn = 0;
        const onSkill = (p: any): void => { if (p.casterGeneralId && (p.casterGeneralId === staff?.id || p.casterGeneralId === logistics?.id) && p.sourceType === SkillSourceType.Ultimate) deputyUlts += 1; };
        svc.event.on(EVENT_NAMES.GeneralSkillUsed, onSkill);
        ctrl.configureDeputyAutoCast({ staff, logistics });
        let n = 0; let t = 0;
        const c = ctrl as any;
        // real：數代打實際放成功的主將奧義，並記下判斷次數
        if (spec.real) { const tr = c.triggerPlayerBattleSkill.bind(ctrl); c.triggerPlayerBattleSkill = (...x: any[]): any => { const r = tr(...x); if (x[1] === SkillSourceType.Ultimate) { if (process.env.ULTLOG === '1') process.stdout.write(`ult try T${turn} ${r}\n`); if (r) { ults += 1; if (!playerUltTurn) playerUltTurn = turn; } } return r; };
          if (process.env.ULTLOG === '1') { const sc = c.shouldFactionCastUltimate.bind(ctrl); c.shouldFactionCastUltimate = (...x: any[]): any => { const r = sc(...x); process.stdout.write(`ult judge T${turn} int${pg.int} iq${x[2]} -> ${r}\n`); return r; }; } }
        // 指定 null 的副將完全不放奧義（否則遊戲會退回主技能）
        for (const role of ['staff', 'logistics'] as const) { const e = c.deputyAuto.get(role); if (e && spec[role]?.ult === null) e.ultimateDone = true; }
        if (spec.deputyTiming) for (const e of c.deputyAuto.values()) e.personality = spec.deputyTiming === 'early' ? 'Brave' : 'Wise';
        const boost = (u: TroopUnit | null): void => {
            const b = u ? spec.troopAttackBonus?.[u.type] ?? spec.troopAttackBonus?.all ?? 0 : 0;
            if (u && b) (u as any).simFlatBonus = b;
        };
        for (; turn <= 31 && !ended; turn += 1) {
            if (!spec.late && !stage && !(spec.cityTroops! > 3000)) assertOfficialTurn(ctrl);
            // 遊戲是畫面更新副將列時（可下指令階段）檢查一次；finalizeEnemyTurn 內那次因流程仍鎖著，放不出來
            // dlim＝主將在場上時，每回合出兵上限少 N（離場恢復）
            if (process.env.PT && !c.turnManager.simPt) { const tm = c.turnManager; tm.simPt = true; Object.defineProperty(tm, 'playerDeployLimit', { get: () => Number(process.env.PT), set: () => undefined, configurable: true }); }
            if (spec.dlim && !c.turnManager.simLimit) {
                const tm = c.turnManager; let base = tm.playerDeployLimit; tm.simLimit = true;
                Object.defineProperty(tm, 'playerDeployLimit', { get: () => c.playerGeneralUnitId ? base - spec.dlim! : base, set: (v: number) => { base = v; }, configurable: true });
            }
            if (spec.noGen) { c.tryDelegateGeneralSortie = (): null => null; (ctrl as any).tryDelegateGeneralSortie = c.tryDelegateGeneralSortie; }
            ctrl.runDeputyAutoCast();
            if (spec.real && !spec.manual) {
                // 整個代打回合都走遊戲的 runPlayerDelegateDeployPhase（放招、派兵、留出兵口、出陣）
                ctrl.enableDelegateFromGeneral();
                if (spec.share) c.delegateSortieConfig = { ...c.delegateSortieConfig, losingShareRate: spec.share, basicCostLosingShareRate: spec.share };
                if (process.env.ULTLOG === '1') fs.appendFileSync('../o2/ult.log', `T${turn} q=${c.delegateQuality} sp=${pg.currentSp}/${pg.maxSp} can=${pg.canUseSkill()} skills=${c.canUsePlayerSkills()} enemies=${c.livingUnitsOf(Faction.Enemy).length}\n`);
                if (spec.clash) c.delegateSortieConfig = { ...c.delegateSortieConfig, clashAttritionRate: spec.clash };
                // force＝第 N 回合起，代打回合開頭不看時機直接出主將（之前照原規則）
                if (spec.force && turn >= spec.force && !c.playerGeneralUnitId) { const cfg = c.delegateSortieConfig; c.delegateSortieConfig = { ...cfg, enabled: false }; ctrl.tryDelegateGeneralSortie(); c.delegateSortieConfig = cfg; }
                // keep＝主將還沒出陣時留幾個空出兵口（遊戲現值 1）
                if (spec.keep && spec.keep !== 1) c.mustKeepGeneralLane = (): boolean => !c.playerGeneralUnitId && !pg.isDead() && c.canPlayerGeneralDuel() && [0, 1, 2, 3, 4].filter((l) => !ctrl.state.getCell(l, 0)?.occupantId && !c.combatResolver.isCellMovementBlocked(l, 0)).length <= spec.keep!;
                // after＝第 N 回合起才用 share 這個快輸門檻（之前 0.35），避開開場我方場上是 0
                if (spec.after && turn < spec.after) c.delegateSortieConfig = { ...c.delegateSortieConfig, losingShareRate: 0.35 };
                // press＝敵軍任一小兵推進到距我方出兵口 N 格內就出主將
                if (spec.press && !c.playerGeneralUnitId && [...ctrl.state.units.values()].filter((u: any) => u.faction === Faction.Enemy && !u.isDead() && !String(u.id).includes('general') && u.depth <= spec.press!).length >= (spec.pressN ?? 1)) { const cfg = c.delegateSortieConfig; c.delegateSortieConfig = { ...cfg, enabled: false }; ctrl.tryDelegateGeneralSortie(); c.delegateSortieConfig = cfg; }
                ctrl.runPlayerDelegateDeployPhase();
                if (c.playerGeneralUnitId && !sortieTurn) sortieTurn = turn;
                ctrl.disableDelegate();
                if (ctrl.resolvePlayerTurn() !== 'ongoing') break;
                duel(ctrl); if (ended) break;
                ctrl.resolveEnemyTurn();
                duel(ctrl); if (ended) break;
                if (ctrl.finalizeEnemyTurn() !== 'ongoing') break;
                continue;
            }
            // 主將奧義：精力滿且場上有敵軍就放（玩家手動放招的同一入口）
            if (spec.playerUlt !== null && pg.canUseSkill()) {
                const target = nearestEnemy(ctrl);
                const ult = target ? buildUltimateSkills(pg)[0] : null;
                if (ult && ctrl.triggerPlayerBattleSkill(ult.skillId, SkillSourceType.Ultimate, {
                    targetMode: resolveBattleSkillTargetMode(ult.skillId, BattleSkillTargetMode.EnemyAll), ultimateId: ult.ultimateId ?? null, targetUnitUid: target,
                })) { ults += 1; if (!playerUltTurn) playerUltTurn = turn; }
            }
            // 主將戰法與副將主動技：借用遊戲的委任代打；奧義已在上面處理，這裡先把精力藏起來避免重放
            ctrl.enableDelegateFromGeneral();
            if (useTactics) {
                const sp = pg.currentSp; pg.currentSp = 0;
                ctrl.runDelegateSkillPhase();
                pg.currentSp = Math.max(sp, pg.currentSp);
                ctrl.runDelegateSupportSkills();
            }
            const mode = spec.mode;
            // manual（手動打法）：每回合照上限派兵；tally＝先出虎符（輪流），出不起才出普通兵
            if (spec.manual) {
                if (spec.early && ctrl.tryDelegateGeneralSortie() && !sortieTurn) sortieTurn = turn;
                const lim = c.turnManager.playerDeployLimit; let done = 0;
                const first = Math.max(0, ctrl.pickDelegateLane());
                for (const lane of [first, 0, 1, 2, 3, 4].filter((v, i, a) => a.indexOf(v) === i)) {
                    if (done >= lim) break;
                    let ok = false;
                    if (((spec.manual === 'tally' && t < Number(process.env.TMAX ?? 99)) || (spec.manual === 'late' && turn >= 3 && t < 1 && done === 0)) && spec.tallies?.length) {
                        const idx = (t + (process.env.ROT === '1' ? spec.seed : 0)) % spec.tallies.length; const card = spec.tallies[idx];
                        const r = ctrl.tryDeployTroop(card.type, lane, undefined, { tally: { cardUid: `sim-${idx}`, templateId: card.templateId, quality: card.quality } });
                        if (r.ok) { ok = true; t += 1; const u: any = r.unit;
                            const b = /^(x|mor|sp|hit|xhit)(\d+)$/.exec(spec.buff ?? '');
                            const sp = /^(?:spec(\d))(?:x(\d+))?$/.exec(spec.buff ?? '');
                            if (sp) {
                                const map = TallyPassive.TALLY_PASSIVE_BY_TEMPLATE as any; const lv = Number(sp[1]);
                                const tid = u.tallyTemplateId ?? card.templateId; const key = `sim${lv}-${card.type}-${tid}`; const base = map[tid] ?? {};
                                const extra = card.type === TroopType.Cavalry ? { chargeDamage: { perCell: lv === 1 ? 0.25 : 0.5, maxCells: 4 } }
                                    : card.type === TroopType.Archer ? {} : { physicalDamageTaken: (base.physicalDamageTaken ?? 1) * (lv === 1 ? 0.5 : 0.3) };
                                map[key] = { ...base, ...extra }; u.tallyTemplateId = key;
                                if (card.type === TroopType.Archer) u.attackRange += lv;
                                if (sp[2]) { const k = Number(sp[2]) / 100; u.tallyStarMultiplier *= k; u.maxHp = Math.round(u.maxHp * k); u.currentHp = u.maxHp; }
                            }
                            if (b?.[1] === 'x') { const k = Number(b[2]) / 100; u.tallyStarMultiplier *= k; u.maxHp = Math.round(u.maxHp * k); u.currentHp = u.maxHp; }
                            if (b?.[1] === 'mor') Morale.applyMoraleFloor(u, Number(b[2]));
                            if (b?.[1] === 'sp') pg.addSp(Number(b[2]));
                            if (b?.[1] === 'hit') u.simExtraHits = Number(b[2]);
                            if (b?.[1] === 'xhit') { u.simExtraHits = 1; const k = Number(b[2]) / 100; u.tallyStarMultiplier *= k; u.maxHp = Math.round(u.maxHp * k); u.currentHp = u.maxHp; }
                        }
                    }
                    // late：虎符還沒出之前，普通兵要留下那張虎符的軍勢
                    const keepPool = spec.manual === 'late' && t < 1 && spec.tallies?.length ? Sortie.TALLY_TROOP_COST[spec.tallies[0].quality] : 0;
                    if (!ok && (!keepPool || c.sortie.poolCurrent - getFieldDeployTroopCost(spec.troops[n % spec.troops.length]) >= keepPool)) { const r = ctrl.tryDeployTroop(spec.troops[n % spec.troops.length], lane); if (r.ok) { ok = true; n += 1; } else if (r.reasons?.length) n += 1; }
                    if (ok) done += 1;
                }
            } else
            // rush（手動早出陣）：先讓主將出陣再派兵
            if (spec.rush && turn >= (spec.lock ?? 1) && ctrl.tryDelegateGeneralSortie() && !sortieTurn) { sortieTurn = turn; if (spec.pen && turn <= 3) pg.currentHp = Math.floor(pg.currentHp * 0.7); }
            // 代打修法：first＝派兵前先照原時機試出主將；reserve＝主將沒出陣時留一個空出兵口給主將
            if (spec.dfix === 'first' && ctrl.tryDelegateGeneralSortie() && !sortieTurn) sortieTurn = turn;
            // tN＝第 N 回合起，派兵前不看時機規則直接出主將（之前照原規則、原順序）
            const tn = /^r?t(\d+)$/.exec(spec.dfix ?? '');
            if (tn && turn >= Number(tn[1]) && !sortieTurn) {
                const cfg = (ctrl as any).delegateSortieConfig; (ctrl as any).delegateSortieConfig = { ...cfg, enabled: false };
                if (ctrl.tryDelegateGeneralSortie()) sortieTurn = turn;
                (ctrl as any).delegateSortieConfig = cfg;
            }
            if (spec.dfix === 'first2' && turn >= 2 && ctrl.tryDelegateGeneralSortie() && !sortieTurn) sortieTurn = turn;
            // cA_S／rcA_S＝改代打出陣門檻：交戰折損率 A%、我方占比 S%（r＝同時留出兵口）
            const th = /^r?c(\d+)_(\d+)$/.exec(spec.dfix ?? '');
            if (th) (ctrl as any).delegateSortieConfig = { enabled: true, clashAttritionRate: Number(th[1]) / 100, losingShareRate: Number(th[2]) / 100 };
            const freeLanes = (): number => [0, 1, 2, 3, 4].filter((l) => !ctrl.state.getCell(l, 0)?.occupantId && !c.combatResolver.isCellMovementBlocked(l, 0)).length;
            if (mode === 'combo') {
                // 混合洗版：先出 3 支混編，剩下的空出兵口塞鄉勇到上限
                const lim = (ctrl as any).turnManager.playerDeployLimit; let done = 0;
                for (const lane of [Math.max(0, ctrl.pickDelegateLane()), 0, 1, 2, 3, 4]) {
                    if (done >= lim) break;
                    const mil = done >= 3;
                    let r = ctrl.tryDeployTroop(mil ? ('infantry' as TroopType) : spec.troops[n % spec.troops.length], lane, undefined, mil ? { militia: true } : {});
                    if (!mil && r.reasons?.length) { n += 1; r = ctrl.tryDeployTroop('infantry' as TroopType, lane, undefined, { militia: true }); if (r.ok) militia += 1; }
                    else if (r.ok) { if (mil) militia += 1; else n += 1; }
                    if (r.ok) { done += 1; boost(r.unit); }
                }
            } else             if (mode === 'auto') {
                const lim = (ctrl as any).turnManager.playerDeployLimit;
                for (let i = 0; i < lim && (ctrl as any).turnManager.canDeployPlayer(); i += 1) {
                    if (/^r(eserve|t|c)/.test(spec.dfix ?? '') && !sortieTurn && !pg.isDead() && freeLanes() <= 1) break;
                    if (!ctrl.tryDelegateDeployAuto()?.ok) break;
                }
            } else if (mode === 'fill' || mode === 'militia') {
                const lim = (ctrl as any).turnManager.playerDeployLimit; let done = 0;
                const first = Math.max(0, ctrl.pickDelegateLane());
                for (const lane of [first, 0, 1, 2, 3, 4].filter((v, i, a) => a.indexOf(v) === i)) {
                    if (done >= lim) break;
                    const mil = mode === 'militia';
                    const r = ctrl.tryDeployTroop(mil ? ('infantry' as TroopType) : spec.troops[n % spec.troops.length], lane, undefined, mil ? { militia: true } : {});
                    if (r.ok) { done += 1; boost(r.unit); if (mil) militia += 1; else n += 1; }
                    else if (!mil && r.reasons?.length) n += 1;
                }
            } else {
            for (let i = 0; i < 3; i += 1) {
                const lane = ctrl.pickDelegateLane();
                if (lane < 0) break;
                let done = false;
                if (spec.tallies?.length) {
                    const idx = t % spec.tallies.length; const card = spec.tallies[idx];
                    const r = ctrl.tryDeployTroop(card.type, lane, undefined, { tally: { cardUid: `sim-${idx}`, templateId: card.templateId, quality: card.quality } });
                    if (r.ok) { t += 1; done = true; boost(r.unit); }
                }
                if (!done) {
                    const r = ctrl.tryDeployTroop(spec.troops[n % spec.troops.length], lane);
                    n += 1;
                    if (r.ok) { done = true; boost(r.unit); }
                    else if (!r.reasons?.length) break;
                }
            }
            }
            if (process.env.NOSORTIE !== '1' && turn >= (spec.lock ?? 1) && ctrl.tryDelegateGeneralSortie() && !sortieTurn) { sortieTurn = turn; if (spec.pen && turn <= 3) pg.currentHp = Math.floor(pg.currentHp * 0.7); }
            ctrl.disableDelegate();
            { let al = 0; for (const u of ctrl.state.units.values() as any) if (u.faction === Faction.Player && !u.isDead() && !String(u.id).includes('general')) al += 1; aliveSum += al; aliveN += 1;
              if ([0, 1, 2, 3, 4].every((l) => ctrl.state.getCell(l, 0)?.occupantId)) blocked += 1; }
            if (process.env.TRACE === '1') process.stdout.write(`T${turn} pool${(ctrl as any).sortie?.poolCurrent} ` + [...ctrl.state.units.values()].filter((u: any) => !u.isDead()).map((u: any) => `${u.faction === Faction.Player ? '我' : '敵'}${String(u.id).includes('general') ? '將' : u.type.slice(0, 2)}${u.lane}.${u.depth}`).sort().join(' ') + '\n');
            if (ctrl.resolvePlayerTurn() !== 'ongoing') break;
            duel(ctrl); if (ended) break;
            ctrl.resolveEnemyTurn();
            duel(ctrl); if (ended) break;
            if (ctrl.finalizeEnemyTurn() !== 'ongoing') break;
        }
        svc.event.off(EVENT_NAMES.GeneralSkillUsed, onSkill);
        const result = ended || c.flowStateMachine.result || 'ongoing';
        return { tallyUses: t, plainUses: n, ults, militia, alive: aliveN ? aliveSum / aliveN : 0, blocked: aliveN ? blocked / aliveN : 0, sortieTurn, dP: deployed.p, dE: deployed.e, dInit: deployed.init, result, turns: Math.min(turn, 30), cause, playerUltTurn, deputyUlts, playerHp: pg.currentHp / pg.maxHp, enemyHp: eg.currentHp / eg.maxHp };
    } finally {
        svc.event.off(EVENT_NAMES.BattleEnded, onEnd);
        restore?.();
    }
}

function nearestEnemy(ctrl: BattleController): string | null {
    let best: TroopUnit | null = null;
    for (const u of ctrl.state.units.values()) {
        if (u.faction !== Faction.Enemy || u.isDead()) continue;
        if (!best || u.depth < best.depth) best = u;
    }
    return best?.id ?? null;
}

/** 單挑：雙方都照遊戲的自動判斷（畫面在自動代打時的做法） */
function duel(ctrl: BattleController): void {
    if (ctrl.isDuelChallengeResolved()) return;
    if (ctrl.isGeneralFacingEnemyGeneral(Faction.Player)) {
        ctrl.resolveDuelChallenge(Faction.Player, ctrl.evaluateDuelAcceptance(Faction.Player).accepted);
    } else if (ctrl.isGeneralFacingEnemyGeneral(Faction.Enemy) && ctrl.shouldEnemyInitiateDuel()) {
        ctrl.resolveDuelChallenge(Faction.Enemy, shouldAutoAcceptDuel(ctrl.estimateDuelOdds(Faction.Player)));
    }
}

/** 勝率的 95% 誤差（Wilson 區間） */
export function wilson(w: number, n: number): [number, number] {
    const z = 1.96; const p = w / n; const d = 1 + z * z / n;
    const m = p + z * z / (2 * n); const s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return [(m - s) / d, (m + s) / d];
}
export { TerrainType };
