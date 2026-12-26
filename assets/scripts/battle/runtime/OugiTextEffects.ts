// @spec-source → 奧義系統.md (doc_spec_0030)；PROG-2 奧義「文字即效果」(2026-12-24 使用者定案)
/**
 * OugiTextEffects — 「文字與效果不符者以文字為準」的個人奧義結算。
 * 以 ultimateId 分流：列在 OUGI_TEXT_EFFECTS 的奧義不走共用 battleSkillId 的 resolver，
 * 其他共用同一招的奧義完全不受影響。下列數值規格沒寫，取最接近的既有招式（暫定）。
 *
 * Unity 對照：像 Dictionary<ultimateId, IAbilityEffect>，查到就用專屬效果，查不到走通用流程。
 */
import { EVENT_NAMES, Faction, GAME_CONFIG, StatusEffect, TerrainType, TroopType } from '../../core/config/Constants';
import type { TroopUnit } from '../../core/models/TroopUnit';
import { services } from '../../core/managers/ServiceLoader';
import { battleTr } from '../../core/managers/BattleTr';
import { terrainGradeOf, battleAptitudeProfileOf } from '../../core/systems/BattleAptitude';
import { BattleSkillTargetMode, type BattleSkillRequest, type SkillExecutionResult } from '../../shared/SkillRuntimeContract';
import type { BattleSkillExecutionContext } from '../skills/BattleSkillResolver';
import { BattleSkillDamageResolver } from '../skills/BattleSkillDamageResolver';
import { resolveBattleSkillProfile } from '../skills/BattleSkillProfiles';
import { BattleSkillTargetSelector } from '../skills/BattleSkillTargetSelector';
import type { BattleState } from '../models/BattleState';
import { selectSingleTarget } from '../shared/SingleExecute';
import { countDown } from '../shared/OugiState';
import { clearMorale, shiftMorale } from '../shared/Morale';
import { OUGI_ADDED_EFFECTS, OUGI_LITERAL_EFFECTS } from './OugiLiteralEffects';

export const OUGI_PARAMS = {
    luBuPurePct: 0.8,
    luBuTurns: 3,
    markBonus: 0.3,
    markTurns: 2,
    drainPct: 0.3,
    knockbackCells: 3,
    emptyFortCells: 1,
    emptyFortTurns: 3,
    slowTurns: 2,
    shockPct: 0.15,
    shockTurns: 4,
    rescueThreshold: 0.7,
    rescueHealPct: 1,
    /** 單騎救主：護主突圍合計回合、路線半徑、每回合逼退格數 */
    escortTurns: 3,
    escortLanes: 4,
    escortCells: 3,
    /** 閉月傾城：最近幾支定身（至少留一支沒定住）、定身回合、全軍緩速／落空／易傷回合、逼退 */
    charmHoldCount: 3,
    charmHoldTurns: 2,
    charmTurns: 4,
    charmMissChance: 0.5,
    charmWeakBonus: 0.3,
    charmPushCells: 2,
    charmPushTurns: 3,
    /** 錦囊妙計：伏兵包圍期間全部敵軍受傷加重 */
    ambushWeakBonus: 0.3,
    surrenderBase: 0.1,
    surrenderMax: 0.3,
    surrenderTurns: 9999,
    stealthTurns: 1,
    defectTurns: 4,
    counterSpyTurns: 4,
    linkShareRatio: 0.5,
    dodgeBonus: 0.3,
    dodgeTurns: 1,
    luoShenCharmTurns: 1,
    waterTurns: 2,
    waterDamagePct: 0.64,
    spearTurns: 2,
    /** 附加效果：火燒／箭雨的扣血比例與次數 */
    fireBackPct: 0.25,
    fireBackTurns: 2,
    arrowBackPct: 0.1,
    arrowBackTurns: 4,
    ambushTurns: 3,
    ambushMoraleDrop: 40,
    ambushMoraleTurns: 4,
    poisonTurns: 4,
    discordTurns: 5,
    discordMoraleDrop: 30,
    discordMoraleTurns: 3,
    rallyCount: 3,
    rallyTurns: 2,
    hasteTurns: 3,
    wolfBlockTurns: 2,
    boostTurns: 3,
    absorbTurns: 1,
    vitalityStealPct: 0.2,
    moraleDrop: 40,
    /** 限增援持續幾次出兵（含施放當回合）：本回合＋之後 2 回合 */
    reinforceLimitTurns: 3,
    revealTurns: 2,
} as const;

export interface OugiEffectInput {
    request: BattleSkillRequest;
    context: BattleSkillExecutionContext;
    state: BattleState;
    faction: Faction;
    /** 施放方主將化身的單位 id；沒有上場時為 null */
    generalUnitId: string | null;
    /** 對方主將化身的單位 id；招降與倒戈不能選它 */
    enemyGeneralUnitId: string | null;
}

/**
 * 回合在「整輪結束」倒數。敵方是在自己的回合施放，若不多給 1 回合，只維持到該輪結束的防禦效果等於沒有作用。
 */
export function guardTurns(i: OugiEffectInput, turns: number): number {
    return i.faction === Faction.Enemy ? turns + 1 : turns;
}

export type OugiDelta = SkillExecutionResult['deltas'][number];
export type OugiEffect = (input: OugiEffectInput) => SkillExecutionResult;

const POSITIVE_EFFECTS: readonly StatusEffect[] = [StatusEffect.Haste, StatusEffect.Fortified, StatusEffect.Invincible];
const GROUP_TARGET_MODES: readonly BattleSkillTargetMode[] = [
    BattleSkillTargetMode.EnemyAll, BattleSkillTargetMode.Line, BattleSkillTargetMode.Fan, BattleSkillTargetMode.Area,
    BattleSkillTargetMode.Tile, BattleSkillTargetMode.AdjacentTiles, BattleSkillTargetMode.AroundSelf,
];

export function opponentOf(faction: Faction): Faction {
    return faction === Faction.Player ? Faction.Enemy : Faction.Player;
}

/** 前進方向（我方 +1、敵方 −1，與自動移動階段一致） */
export function forwardOf(faction: Faction): number {
    return faction === Faction.Player ? 1 : -1;
}

function alive(units: TroopUnit[]): TroopUnit[] {
    return units.filter((u) => !u.isDead());
}

export function foesOf(i: OugiEffectInput): TroopUnit[] {
    return alive(i.context.getOpposingUnits(i.faction));
}

export function alliesOf(i: OugiEffectInput): TroopUnit[] {
    return alive(i.context.getFactionUnits(i.faction));
}

/** 「自身」＝主將化身；沒上場時用己方最前面的部隊代表 */
export function selfUnit(i: OugiEffectInput): TroopUnit | null {
    const general = i.generalUnitId ? i.context.getUnit(i.generalUnitId) : null;
    if (general && !general.isDead() && general.faction === i.faction) return general;
    const dir = forwardOf(i.faction);
    return alliesOf(i).sort((a, b) => (b.depth - a.depth) * dir || a.lane - b.lane)[0] ?? null;
}

function lockedOr(units: TroopUnit[], uid: string | null | undefined): TroopUnit | null {
    return uid ? units.find((u) => u.id === uid) ?? null : null;
}

function byAttackDesc(units: TroopUnit[]): TroopUnit[] {
    return units.sort((a, b) => b.getEffectiveAttack() - a.getEffectiveAttack() || (a.id < b.id ? -1 : 1));
}

export function lowestHp(units: TroopUnit[], lockedId: string | null | undefined): TroopUnit | null {
    return selectSingleTarget(units.map((u) => ({ id: u.id, currentHp: u.currentHp, maxHp: u.getEffectiveMaxHp(), attack: 0, isDead: () => u.isDead(), unit: u })), 'lowest-hp-ratio', lockedId ?? null)?.unit ?? null;
}

export function done(i: OugiEffectInput, deltas: OugiDelta[], lines: string[]): SkillExecutionResult {
    i.context.emitSkillEffect(i.request.battleSkillId, i.faction);
    return {
        requestId: `${i.request.ownerUid}:${i.request.battleSkillId}`,
        battleSkillId: i.request.battleSkillId,
        applied: true,
        deltas,
        battleLogLines: lines.map((line) => `${i.request.ultimateId}:${line}`),
    };
}

/** 沒有合法目標：不生效、不扣任何資源 */
export function noTarget(i: OugiEffectInput): SkillExecutionResult {
    return {
        requestId: `${i.request.ownerUid}:${i.request.battleSkillId}`,
        battleSkillId: i.request.battleSkillId,
        applied: false,
        blockedReason: 'no-target',
        deltas: [],
        battleLogLines: [`${i.request.ultimateId} found no target`],
    };
}

/** 附加效果自動重複：施放當下由呼叫端做第一次，之後每輪結束再做一次，合計 turns 次 */
function repeatEachRound(i: OugiEffectInput, turns: number, run: (again: OugiEffectInput) => void): void {
    if (turns <= 1) return;
    // 副將施放時，之後幾回合仍用當下那位施放者算傷害
    const caster = i.context.getCasterGeneral(i.faction);
    const again: OugiEffectInput = { ...i, context: { ...i.context, getCasterGeneral: () => caster } };
    // 敵方在自己回合施放，緊接著就是輪末；先空過一次，避免同一回合連打兩下
    i.state.ougi.followUps.push({ turnsLeft: turns - 1, delay: i.faction === Faction.Enemy ? 1 : 0, run: () => run(again) });
}

/** 附加效果：現在做一次，之後每輪結束再做，合計 turns 次 */
export function echo(i: OugiEffectInput, turns: number, run: (again: OugiEffectInput) => void): void {
    run(i);
    repeatEachRound(i, turns, run);
}

/** 原效果＋附加效果。always＝原效果沒有目標時照樣施放（扣資源、發附加效果） */
function plus(base: OugiEffect, extra: (i: OugiEffectInput) => void, always = false): OugiEffect {
    return (i) => {
        let result = base(i);
        if (!result.applied) {
            if (!always) return result;
            result = done(i, [], ['extra-only']);
        }
        extra(i);
        return result;
    };
}

/** 對方主將以外、攻擊最高的一支直接除掉；ambush＝先演一下伏兵殺出 */
function removeStrongest(i: OugiEffectInput, ambush = false): void {
    const target = byAttackDesc(foesOf(i).filter((u) => u.id !== i.enemyGeneralUnitId))[0];
    if (target && ambush) {
        services().event.emit(EVENT_NAMES.OugiNotice, { kind: 'ambush', faction: target.faction, cells: [{ lane: target.lane, depth: target.depth }] });
    }
    if (target) hit(i, target, target.getEffectiveMaxHp(), []);
}

/** 對方主將以外的全部部隊各扣最大兵力比例 */
export function burnAll(i: OugiEffectInput, pct: number): void {
    if (i.state.ougi.fireproof.has(opponentOf(i.faction))) return;
    for (const unit of foesOf(i)) {
        if (unit.id !== i.enemyGeneralUnitId) hit(i, unit, Math.floor(unit.getEffectiveMaxHp() * pct), []);
    }
}

function shakeAll(i: OugiEffectInput, drop: number): void {
    for (const unit of foesOf(i)) shiftMorale(unit, -drop);
}

/** 對方主將以外攻擊最高的一支倒戈 1 回合 */
function sowDefector(i: OugiEffectInput): void {
    const target = byAttackDesc(foesOf(i).filter((u) => u.id !== i.enemyGeneralUnitId))[0];
    if (target) i.context.controlUnit?.(target, i.faction, guardTurns(i, 1));
}

export function hasteAllies(i: OugiEffectInput): void {
    for (const unit of alliesOf(i)) i.context.applyBuff(unit, StatusEffect.Haste, guardTurns(i, 1));
}

/** 陣亡部隊滿血歸隊（主將化身除外），每次最多 rallyCount 支 */
function rallyFallen(i: OugiEffectInput): void {
    for (let n = 0; n < OUGI_PARAMS.rallyCount; n++) {
        const unit = i.state.reviveFallenUnit(i.faction, 1, (u) => u.id.indexOf('-general-') < 0);
        if (!unit) return;
        unit.shield = 0;
        clearMorale(unit);
        i.state.unitDots.delete(unit.id);
        i.state.unitBurns.delete(unit.id);
        services().event.emit(EVENT_NAMES.UnitRevived, { unitId: unit.id, lane: unit.lane, depth: unit.depth, faction: unit.faction, type: unit.type, unitName: unit.name });
    }
}

/** 原效果重複施放 turns 次；第一次沒生效就不排後續 */
function repeated(effect: OugiEffect, turns: () => number): OugiEffect {
    return (i) => {
        const first = effect(i);
        if (first.applied) repeatEachRound(i, turns(), effect);
        return first;
    };
}

/** 限制對方增援：turns 回合內每回合最多一隊 */
function limitReinforcement(i: OugiEffectInput, turns: number): void {
    i.state.ougi.reinforceLimit.set(opponentOf(i.faction), guardTurns(i, turns));
    services().event.emit(EVENT_NAMES.OugiNotice, { kind: 'reinforce-limit', faction: opponentOf(i.faction), cells: [], turns });
}

export function hit(i: OugiEffectInput, unit: TroopUnit, damage: number, deltas: OugiDelta[]): void {
    i.context.applyDamage(unit, damage, i.faction);
    deltas.push({ unitUid: unit.id, deltaHp: -damage });
}

export function buff(i: OugiEffectInput, unit: TroopUnit, effect: StatusEffect, turns: number, deltas: OugiDelta[]): void {
    i.context.applyBuff(unit, effect, turns);
    deltas.push({ unitUid: unit.id, addBuffs: [effect], notes: `duration:${turns}` });
}

/** 朝己方後方退最多 cells 格，撞到人或擋路格就停；回傳實際退的格數 */
export function retreat(i: OugiEffectInput, unit: TroopUnit, cells: number): number {
    const back = -forwardOf(unit.faction);
    let moved = 0;
    while (moved < cells && i.context.isCellFreeForPush?.(unit.lane, unit.depth + back)) {
        i.context.pushUnitTo?.(unit, unit.lane, unit.depth + back);
        moved += 1;
    }
    return moved;
}

// ── A：接上既有機制 ──

/** 呂布・天下無雙：單一目標最大 HP 80% 純傷害（連 3 回合） */
const luBu5: OugiEffect = (i) => {
    const foes = foesOf(i);
    const target = lockedOr(foes, i.request.targetUnitUid) ?? lowestHp(foes, null);
    if (!target) return noTarget(i);
    const deltas: OugiDelta[] = [];
    hit(i, target, Math.floor(target.getEffectiveMaxHp() * OUGI_PARAMS.luBuPurePct), deltas);
    return done(i, deltas, [`pure:${target.id}`]);
};

/** 司馬懿・狼顧之相：標記最弱的敵軍，我方對其傷害 +35% */
const simaYi1: OugiEffect = (i) => {
    const foes = foesOf(i);
    const target = lockedOr(foes, i.request.targetUnitUid) ?? lowestHp(foes, null);
    if (!target) return noTarget(i);
    i.state.ougi.marks.set(target.id, { faction: i.faction, bonus: OUGI_PARAMS.markBonus, turnsLeft: OUGI_PARAMS.markTurns });
    return done(i, [{ unitUid: target.id, notes: 'mark' }], [`mark:${target.id}`]);
};

/** 貂蟬・紅顏絕計：吸敵方最高攻 30% 轉自身護盾 */
const diaoChan4: OugiEffect = (i) => {
    const target = byAttackDesc(foesOf(i))[0];
    const self = selfUnit(i);
    if (!target || !self) return noTarget(i);
    const shield = Math.floor(target.getEffectiveAttack() * OUGI_PARAMS.drainPct);
    const gained = Math.max(0, shield - self.shield);
    self.shield += gained;
    if (gained > 0) services().event.emit(EVENT_NAMES.ShieldGranted, { unitId: self.id, amount: gained, lane: self.lane, depth: self.depth });
    return done(i, [{ unitUid: self.id, notes: `shield:${gained}` }], [`drain:${target.id}:${gained}`]);
};

/** 諸葛亮・空城退敵：全體敵軍後退 1 格並減速 2 回合（連 3 回合） */
const zhugeLiang4: OugiEffect = (i) => {
    const dir = forwardOf(opponentOf(i.faction));
    // 最後排先退，才不會擋住前面的人
    const foes = foesOf(i).sort((a, b) => (a.depth - b.depth) * dir);
    if (!foes.length) return noTarget(i);
    const deltas: OugiDelta[] = [];
    for (const unit of foes) {
        deltas.push({ unitUid: unit.id, notes: `knockback:${retreat(i, unit, OUGI_PARAMS.emptyFortCells)}` });
        buff(i, unit, StatusEffect.Slow, OUGI_PARAMS.slowTurns, deltas);
    }
    return done(i, deltas, ['retreat']);
};

/** 張飛・蛇矛裂陣：直線敵軍連續穿刺 3 次，逐段增傷（數值沿用趙雲直線三連擊） */
const zhangFei3: OugiEffect = (i) => {
    const profile = resolveBattleSkillProfile('zhao-yun-pierce');
    const caster = i.context.getCasterGeneral(i.faction);
    if (!profile || !caster) return noTarget(i);
    const targets = new BattleSkillTargetSelector().selectTargets({ ...i.request, targetMode: BattleSkillTargetMode.Line }, profile, i.context);
    if (!targets.length) return noTarget(i);
    const resolver = new BattleSkillDamageResolver();
    const deltas: OugiDelta[] = [];
    let hits = 0;
    for (let stage = 0; stage < (profile.hitStageMultipliers?.length ?? 1); stage += 1) {
        for (const unit of targets) {
            if (unit.isDead()) continue;
            hit(i, unit, resolver.resolveDamage(profile, caster, unit, i.context, hits, stage, i.request.ultimateAttack), deltas);
            hits += 1;
        }
    }
    return done(i, deltas, ['pierce']);
};

/** 震盪：以 unit 為中心周圍一圈的敵軍各扣最大 HP 比例 */
function shockAround(state: BattleState, unit: TroopUnit, pct: number, damage: (target: TroopUnit, amount: number) => void): void {
    for (const target of Array.from(state.units.values())) {
        if (target.faction === unit.faction || target.isDead()) continue;
        if (Math.abs(target.lane - unit.lane) > 1 || Math.abs(target.depth - unit.depth) > 1) continue;
        damage(target, Math.floor(target.getEffectiveMaxHp() * pct));
    }
}

/** 張飛・長坂戰神：自身免控，周圍敵軍持續受震盪傷害 */
const zhangFei5: OugiEffect = (i) => {
    const self = selfUnit(i);
    if (!self) return noTarget(i);
    const buffs = services().buff;
    for (const effect of [StatusEffect.Stun, StatusEffect.Rooted, StatusEffect.Slow]) buffs.removeBuff(self.id, effect);
    // 施放當下震一次，之後每輪結束再震，合計 shockTurns 次
    i.state.ougi.shocks.set(self.id, { faction: i.faction, unitId: self.id, pct: OUGI_PARAMS.shockPct, turnsLeft: OUGI_PARAMS.shockTurns });
    const deltas: OugiDelta[] = [{ unitUid: self.id, notes: 'control-immune' }];
    shockAround(i.state, self, OUGI_PARAMS.shockPct, (target, amount) => hit(i, target, amount, deltas));
    return done(i, deltas, [`shock:${self.id}`]);
};

/** 護住 wardId：打不死、加快，並把附近路線的敵軍往後逼退 */
function escort(i: OugiEffectInput, wardId: string): void {
    const ward = i.context.getUnit(wardId);
    if (!ward || ward.isDead() || ward.faction !== i.faction) return;
    i.context.applyBuff(ward, StatusEffect.Invincible, guardTurns(i, 1));
    i.context.applyBuff(ward, StatusEffect.Haste, guardTurns(i, 1));
    const dir = forwardOf(opponentOf(i.faction));
    // 最後排先退，才不會擋住前面的人
    const near = foesOf(i).filter((u) => Math.abs(u.lane - ward.lane) <= OUGI_PARAMS.escortLanes).sort((a, b) => (a.depth - b.depth) * dir);
    for (const unit of near) retreat(i, unit, OUGI_PARAMS.escortCells);
}

/** 趙雲・單騎救主：救回一名兵力低於 70% 的友軍並回滿；連 3 回合護他打不死、逼退敵軍讓他突圍 */
const zhaoYun2: OugiEffect = (i) => {
    const dying = alliesOf(i).filter((u) => u.currentHp / u.getEffectiveMaxHp() < OUGI_PARAMS.rescueThreshold);
    const target = lockedOr(dying, i.request.targetUnitUid) ?? lowestHp(dying, null);
    if (!target) return noTarget(i);
    const moved = retreat(i, target, OUGI_PARAMS.knockbackCells);
    i.context.healUnit(target, Math.floor(target.getEffectiveMaxHp() * OUGI_PARAMS.rescueHealPct), i.faction);
    echo(i, OUGI_PARAMS.escortTurns, (again) => escort(again, target.id));
    return done(i, [{ unitUid: target.id, notes: `rescue:${moved}` }], [`rescue:${target.id}`]);
};

/** 孫權・制衡吳都：敵方增益最多的部隊，增益整批轉給我方自身 */
const sunQuan3: OugiEffect = (i) => {
    const buffs = services().buff;
    const self = selfUnit(i);
    const count = (u: TroopUnit) => buffs.getBuffs(u.id).filter((b) => POSITIVE_EFFECTS.indexOf(b.effect) >= 0).length + (u.shield > 0 ? 1 : 0) + (u.morale > 0 ? 1 : 0);
    const source = foesOf(i).sort((a, b) => count(b) - count(a) || b.shield - a.shield || (a.id < b.id ? -1 : 1))[0];
    if (!self || !source || count(source) === 0) return noTarget(i);
    const deltas: OugiDelta[] = [];
    for (const entry of buffs.getBuffs(source.id).filter((b) => POSITIVE_EFFECTS.indexOf(b.effect) >= 0)) {
        buffs.removeBuff(source.id, entry.effect);
        deltas.push({ unitUid: source.id, removeBuffs: [entry.effect] });
        buff(i, self, entry.effect, entry.remainingTurns, deltas);
    }
    self.shield += source.shield;
    source.shield = 0;
    self.morale = Math.max(self.morale, source.morale);
    self.moraleTurns = Math.max(self.moraleTurns, source.moraleTurns);
    source.morale = source.moraleSiege;
    source.moraleTurns = 0;
    return done(i, deltas, [`transfer:${source.id}:${self.id}`]);
};

/** 貂蟬・閉月傾城：敵軍看呆——最近幾支定身，其餘緩速；全軍出手常落空、破綻大開、陣腳後退 */
const diaoChan1: OugiEffect = (i) => {
    const foes = foesOf(i);
    if (!foes.length) return noTarget(i);
    const dir = forwardOf(opponentOf(i.faction));
    // 走在最前面（離我方最近）的先被定住；不可定住全軍
    const held = [...foes].sort((a, b) => (b.depth - a.depth) * dir || a.lane - b.lane)
        .slice(0, Math.min(OUGI_PARAMS.charmHoldCount, foes.length - 1));
    const deltas: OugiDelta[] = [];
    for (const unit of held) buff(i, unit, StatusEffect.Stun, guardTurns(i, OUGI_PARAMS.charmHoldTurns), deltas);
    const heldIds = new Set(held.map((u) => u.id));
    i.state.ougi.charmMissChance = OUGI_PARAMS.charmMissChance;
    // 之後新出場的敵軍同樣看呆（不定身）
    echo(i, OUGI_PARAMS.charmTurns, (again) => {
        for (const unit of foesOf(again)) {
            again.state.ougi.charmed.set(unit.id, guardTurns(again, 1));
            again.state.ougi.marks.set(unit.id, { faction: again.faction, bonus: OUGI_PARAMS.charmWeakBonus, turnsLeft: guardTurns(again, 1) });
            if (!heldIds.has(unit.id)) again.context.applyBuff(unit, StatusEffect.Slow, guardTurns(again, 1));
        }
    });
    echo(i, OUGI_PARAMS.charmPushTurns, (again) => {
        const forward = forwardOf(opponentOf(again.faction));
        // 最後排先退，才不會擋住前面的人
        for (const unit of [...foesOf(again)].sort((a, b) => (a.depth - b.depth) * forward)) retreat(again, unit, OUGI_PARAMS.charmPushCells);
    });
    return done(i, deltas, [`charm:${held.length}/${foes.length}`]);
};

/** 曹操・天下歸心：嘗試招降全體敵軍，基本成功率 10%，依魅力差增減，最高 30% */
const caoCao5: OugiEffect = (i) => {
    const caster = i.context.getCasterGeneral(i.faction);
    const enemyGeneral = i.state.getGeneral(opponentOf(i.faction));
    // 敵方主將化身不能招降（勝負判定靠它）
    const foes = foesOf(i).filter((u) => u.id !== i.enemyGeneralUnitId);
    if (!caster || !foes.length) return noTarget(i);
    const chance = Math.min(OUGI_PARAMS.surrenderMax, Math.max(0, OUGI_PARAMS.surrenderBase + (caster.cha - (enemyGeneral?.cha ?? 0)) / 100));
    // 伺服器要能重演，招降只能用戰場亂數；漏傳直接報錯，不可退回系統亂數
    const context = i.context;
    if (!context.randomSource) throw new Error('[OugiTextEffects] 天下歸心需要 context.randomSource');
    const random = (): number => context.randomSource!();
    const deltas: OugiDelta[] = [];
    for (const unit of foes) {
        if (random() >= chance * (1 - unit.controlResistChance)) continue;
        if (i.context.controlUnit?.(unit, i.faction, OUGI_PARAMS.surrenderTurns)) deltas.push({ unitUid: unit.id, notes: 'surrender' });
    }
    return done(i, deltas, [`surrender:${deltas.length}/${foes.length}`]);
};

// ── B：新增的戰場規則 ──

/** 司馬懿・韜光養晦：隱匿 1 回合，現身時回滿 SP */
const simaYi2: OugiEffect = (i) => {
    const self = selfUnit(i);
    i.state.ougi.stealth.set(i.faction, { unitId: self?.id ?? null, turnsLeft: guardTurns(i, OUGI_PARAMS.stealthTurns) });
    return done(i, self ? [{ unitUid: self.id, notes: 'stealth' }] : [], ['stealth']);
};

/** 司馬懿・反間奪心：1 名敵將倒戈 4 回合，周遭（一圈內）敵軍士氣下降（連 4 回合） */
const simaYi3: OugiEffect = (i) => {
    const foes = foesOf(i).filter((u) => u.id !== i.enemyGeneralUnitId);
    const target = lockedOr(foes, i.request.targetUnitUid) ?? byAttackDesc(foes)[0];
    if (!target) return noTarget(i);
    if (!i.context.controlUnit?.(target, i.faction, OUGI_PARAMS.defectTurns)) return noTarget(i);
    const deltas: OugiDelta[] = [{ unitUid: target.id, notes: `control:${OUGI_PARAMS.defectTurns}` }];
    for (const unit of foesOf(i)) {
        if (unit.id === target.id || Math.abs(unit.lane - target.lane) > 1 || Math.abs(unit.depth - target.depth) > 1) continue;
        shiftMorale(unit, -OUGI_PARAMS.moraleDrop);
        deltas.push({ unitUid: unit.id, notes: `morale:-${OUGI_PARAMS.moraleDrop}` });
    }
    return done(i, deltas, [`defect:${target.id}`]);
};

/** 貂蟬・連環離間：2 名敵軍互相標記，承受共享傷害 */
const diaoChan2: OugiEffect = (i) => {
    const [a, b] = byAttackDesc(foesOf(i));
    if (!a || !b) return noTarget(i);
    i.context.registerDamageLink(a, [b], OUGI_PARAMS.linkShareRatio, i.request.battleSkillId);
    i.context.registerDamageLink(b, [a], OUGI_PARAMS.linkShareRatio, i.request.battleSkillId);
    return done(i, [{ unitUid: a.id, notes: 'link' }, { unitUid: b.id, notes: 'link' }], [`link:${a.id}:${b.id}`]);
};

/** 曹植・洛神賦影：自身閃避提升，魅惑最近敵軍 1 回合（魅惑沿用既有的暈眩近似） */
const caoZhi2: OugiEffect = (i) => {
    const self = selfUnit(i);
    if (!self) return noTarget(i);
    i.state.ougi.dodgeBonus = OUGI_PARAMS.dodgeBonus;
    i.state.ougi.dodge.set(self.id, guardTurns(i, OUGI_PARAMS.dodgeTurns));
    const deltas: OugiDelta[] = [{ unitUid: self.id, notes: 'dodge' }];
    const distance = (u: TroopUnit) => Math.abs(u.lane - self.lane) + Math.abs(u.depth - self.depth);
    const nearest = foesOf(i).sort((a, b) => distance(a) - distance(b) || (a.id < b.id ? -1 : 1))[0];
    if (nearest) buff(i, nearest, StatusEffect.Stun, OUGI_PARAMS.luoShenCharmTurns, deltas);
    return done(i, deltas, ['luo-shen']);
};

/** 關羽・水淹七軍：全場變水域 2 回合，非水戰適性的敵軍大傷 */
const guanYu3: OugiEffect = (i) => {
    const original = i.state.ougi.water?.original ?? new Map<string, TerrainType>();
    for (let lane = 0; lane < GAME_CONFIG.GRID_LANES; lane++) {
        for (let depth = 0; depth < GAME_CONFIG.GRID_DEPTH; depth++) {
            const cell = i.state.getCell(lane, depth);
            if (!cell) continue;
            const key = `${lane},${depth}`;
            if (!original.has(key)) original.set(key, cell.terrain);
            cell.terrain = TerrainType.River;
        }
    }
    i.state.ougi.water = { turnsLeft: OUGI_PARAMS.waterTurns, original };
    const grade = terrainGradeOf(battleAptitudeProfileOf(i.state.getGeneral(opponentOf(i.faction))), TerrainType.River);
    const deltas: OugiDelta[] = [];
    if (grade !== 'S' && grade !== 'A') {
        for (const unit of foesOf(i)) {
            if (unit.type !== TroopType.Navy) hit(i, unit, Math.floor(unit.getEffectiveMaxHp() * OUGI_PARAMS.waterDamagePct), deltas);
        }
    }
    return done(i, deltas, ['flood']);
};

/** 孫權・江東帝業：我方水域與平原加成翻倍 3 回合，敵軍本回合與之後 2 回合每回合最多增援一隊 */
const sunQuan5: OugiEffect = (i) => {
    i.state.ougi.riverPlainBoost.set(i.faction, OUGI_PARAMS.boostTurns);
    limitReinforcement(i, OUGI_PARAMS.reinforceLimitTurns);
    return done(i, [], ['river-plain-boost']);
};

/** 周瑜・曲有誤周郎顧：無效化敵方下 1 次群體技能 */
const zhouYu2: OugiEffect = (i) => {
    i.state.ougi.nullify.set(i.faction, 1);
    return done(i, [], ['nullify-ready']);
};

/** 諸葛亮・草船借箭：吸收遠程攻擊 1 回合，吸收到的傷害轉成自軍護盾 */
const zhugeLiang2: OugiEffect = (i) => {
    i.state.ougi.absorbRanged.set(i.faction, guardTurns(i, OUGI_PARAMS.absorbTurns));
    return done(i, [], ['absorb-ranged']);
};

/** 郭嘉・鬼謀先機：偷取敵方主將 20%（精力上限計）精力；敵方沒有精力可偷就不生效、不扣資源 */
const guoJia1: OugiEffect = (i) => {
    const caster = i.context.getCasterGeneral(i.faction);
    const enemy = i.state.getGeneral(opponentOf(i.faction));
    if (!caster || !enemy) return noTarget(i);
    const stolen = Math.min(enemy.vitality, Math.floor(enemy.maxVitality * OUGI_PARAMS.vitalityStealPct));
    if (!(stolen > 0)) return noTarget(i);
    const change = (general: typeof enemy, faction: Faction, next: number) => {
        const before = general.vitality;
        general.vitality = next;
        // 事件只帶陣營，畫面當成主將的精力；副將施放時不發
        if (before !== next && general === i.state.getGeneral(faction)) {
            services().event.emit(EVENT_NAMES.GeneralVitalityChanged, { faction, vitality: next, maxVitality: general.maxVitality, before });
        }
    };
    change(enemy, opponentOf(i.faction), enemy.vitality - stolen);
    change(caster, i.faction, Math.min(caster.maxVitality, caster.vitality + stolen));
    return done(i, [], [`steal-vitality:${stolen}`]);
};

/** 諸葛亮・錦囊妙計：本回合與下回合，敵方出兵路線預告不受軍師智力與視野限制 */
const zhugeLiang1: OugiEffect = (i) => {
    i.state.ougi.revealIntent.set(i.faction, OUGI_PARAMS.revealTurns);
    return done(i, [], ['reveal-intent']);
};

export const OUGI_TEXT_EFFECTS: Readonly<Record<string, OugiEffect>> = {
    'ult-lu-bu-5': repeated(luBu5, () => OUGI_PARAMS.luBuTurns),
    'ult-sima-yi-1': plus(simaYi1, (i) => limitReinforcement(i, OUGI_PARAMS.wolfBlockTurns), true),
    'ult-diao-chan-4': plus(diaoChan4, (i) => echo(i, OUGI_PARAMS.poisonTurns, (again) => removeStrongest(again))),
    'ult-zhuge-liang-4': repeated(zhugeLiang4, () => OUGI_PARAMS.emptyFortTurns),
    'ult-zhang-fei-3': repeated(zhangFei3, () => OUGI_PARAMS.spearTurns),
    'ult-zhang-fei-5': zhangFei5,
    'ult-zhao-yun-2': zhaoYun2,
    'ult-sun-quan-3': plus(sunQuan3, (i) => echo(i, OUGI_PARAMS.rallyTurns, rallyFallen), true),
    'ult-diao-chan-1': diaoChan1,
    'ult-cao-cao-5': caoCao5,
    'ult-sima-yi-2': plus(simaYi2, (i) => echo(i, OUGI_PARAMS.rallyTurns, rallyFallen)),
    'ult-sima-yi-3': repeated(simaYi3, () => OUGI_PARAMS.counterSpyTurns),
    'ult-diao-chan-2': plus(diaoChan2, (i) => {
        echo(i, OUGI_PARAMS.discordTurns, sowDefector);
        echo(i, OUGI_PARAMS.discordMoraleTurns, (again) => shakeAll(again, OUGI_PARAMS.discordMoraleDrop));
    }),
    'ult-cao-zhi-2': plus(caoZhi2, (i) => echo(i, OUGI_PARAMS.hasteTurns, hasteAllies)),
    'ult-guan-yu-3': guanYu3,
    'ult-sun-quan-5': sunQuan5,
    'ult-zhou-yu-2': plus(zhouYu2, (i) => echo(i, OUGI_PARAMS.fireBackTurns, (again) => burnAll(again, OUGI_PARAMS.fireBackPct))),
    'ult-zhuge-liang-2': plus(zhugeLiang2, (i) => echo(i, OUGI_PARAMS.arrowBackTurns, (again) => burnAll(again, OUGI_PARAMS.arrowBackPct))),
    'ult-guo-jia-1': plus(guoJia1, (i) => echo(i, OUGI_PARAMS.hasteTurns, hasteAllies), true),
    'ult-zhuge-liang-1': plus(zhugeLiang1, (i) => {
        echo(i, OUGI_PARAMS.ambushTurns, (again) => {
            removeStrongest(again, true);
            for (const unit of foesOf(again)) again.state.ougi.marks.set(unit.id, { faction: again.faction, bonus: OUGI_PARAMS.ambushWeakBonus, turnsLeft: guardTurns(again, 1) });
        });
        echo(i, OUGI_PARAMS.ambushMoraleTurns, (again) => shakeAll(again, OUGI_PARAMS.ambushMoraleDrop));
    }),
};

/** 每招一句畫面提示（施放生效時跳一次）；鍵值見 i18n-requests/PROG-2-ougi-table-v3-1224.json */
const OUGI_HINTS: Readonly<Record<string, string>> = {
    'ult-cao-cao-5': '天下歸心：對方有人被說服，當場投降過來',
    'ult-lu-bu-5': '天下無雙：呂布連三回合，每回合重創對方一支部隊',
    'ult-sima-yi-3': '反間奪心：對方猛將接連倒戈，身邊的人沒了鬥志',
    'ult-zhuge-liang-4': '空城退敵：對方連三回合向後退，腳步也慢了',
    'ult-zhang-fei-5': '長坂戰神：張飛大吼，身邊的敵人連四回合受重創',
    'ult-sun-quan-5': '江東帝業：封住長江，本回合與之後兩回合，對方每回合只能增援一隊',
    'ult-zhang-fei-3': '蛇矛裂陣：張飛直線猛刺，下回合再刺一次',
    'ult-guan-yu-3': '水淹七軍：大水淹沒戰場，不懂水戰的部隊重傷',
    'ult-zhou-yu-2': '曲有誤周郎顧：周瑜看破下一招，連兩回合火燒對方全軍',
    'ult-zhuge-liang-2': '草船借箭：收下來箭化為護盾，再連四回合射回去',
    'ult-sima-yi-1': '狼顧之相：斷了對方糧道，本回合與下一回合只能增援一隊',
    'ult-zhuge-liang-1': '錦囊妙計：伏兵連三回合除掉最猛的部隊，敵軍破綻大開',
    'ult-diao-chan-4': '紅顏絕計：連四回合毒倒對方最猛的部隊',
    'ult-diao-chan-1': '閉月傾城：對方看呆了，破綻大開、陣腳直往後退',
    'ult-diao-chan-2': '連環離間：對方互相猜忌，接連有人倒戈',
    'ult-sun-quan-3': '制衡吳都：奪走對方強化，陣亡部隊滿血歸隊',
    'ult-sima-yi-2': '韜光養晦：暫且隱忍，敗退部隊重整歸隊',
    'ult-guo-jia-1': '鬼謀先機：偷走對方精力，我軍連三回合搶快行軍',
    'ult-cao-zhi-2': '洛神賦影：身法飄忽惑敵，我軍連三回合步伐輕快',
    'ult-zhao-yun-2': '單騎救主：趙雲護住傷兵，連三回合逼退對方突圍',
};

export function ougiHintKeyOf(ultimateId: string): string {
    return `battle.ougi.hint.${ultimateId.replace(/-/g, '_')}`;
}

export function ougiHintLine(ultimateId: string | null | undefined): string | null {
    const fallback = ultimateId ? OUGI_HINTS[ultimateId] : undefined;
    return fallback ? battleTr(ougiHintKeyOf(ultimateId as string), fallback) : null;
}

export function ougiTextEffectOf(ultimateId: string | null | undefined): OugiEffect | null {
    return (ultimateId && (OUGI_TEXT_EFFECTS[ultimateId] ?? OUGI_LITERAL_EFFECTS[ultimateId])) || null;
}

/** 保留共用戰法的傷害，另外補上文字寫的效果 */
export function ougiAddedEffectOf(ultimateId: string | null | undefined): ((i: OugiEffectInput) => void) | null {
    return (ultimateId && OUGI_ADDED_EFFECTS[ultimateId]) || null;
}

/** 對方若備好「無效化」，這次群體技能就被看破（用掉一次）；回傳看破的結果，沒有則 null */
export function consumeOugiNullify(state: BattleState, casterFaction: Faction, request: BattleSkillRequest): SkillExecutionResult | null {
    const defender = opponentOf(casterFaction);
    const charges = state.ougi.nullify.get(defender);
    if (!charges || GROUP_TARGET_MODES.indexOf(request.targetMode) < 0) return null;
    if (charges <= 1) state.ougi.nullify.delete(defender);
    else state.ougi.nullify.set(defender, charges - 1);
    return {
        requestId: `${request.ownerUid}:${request.battleSkillId}`,
        battleSkillId: request.battleSkillId,
        applied: true,
        deltas: [],
        battleLogLines: [`ult-zhou-yu-2:nullified:${request.battleSkillId}`],
    };
}

/** 一整輪結束：震盪傷害、現身回 SP、水域復原、各種回合倒數 */
export function tickOugiEffects(state: BattleState, damage: (target: TroopUnit, amount: number, faction: Faction) => void): void {
    const ougi = state.ougi;
    for (const [unitId, shock] of Array.from(ougi.shocks)) {
        const unit = state.units.get(unitId);
        shock.turnsLeft -= 1;
        if (!unit || unit.isDead() || shock.turnsLeft <= 0) {
            ougi.shocks.delete(unitId);
            continue;
        }
        shockAround(state, unit, shock.pct, (target, amount) => damage(target, amount, shock.faction));
    }
    for (const [faction, stealth] of Array.from(ougi.stealth)) {
        stealth.turnsLeft -= 1;
        if (stealth.turnsLeft > 0) continue;
        ougi.stealth.delete(faction);
        const general = state.getGeneral(faction);
        if (general && !general.isDead()) {
            general.addSp(general.maxSp);
            services().event.emit(EVENT_NAMES.GeneralSpChanged, { faction, sp: general.currentSp, maxSp: general.maxSp });
        }
    }
    for (const [unitId, mark] of Array.from(ougi.marks)) {
        mark.turnsLeft -= 1;
        if (mark.turnsLeft <= 0) ougi.marks.delete(unitId);
    }
    countDown(ougi.silenced);
    countDown(ougi.fireproof);
    for (const [faction, guardian] of Array.from(ougi.guardians)) {
        guardian.turnsLeft -= 1;
        if (guardian.turnsLeft <= 0) ougi.guardians.delete(faction);
    }
    countDown(ougi.charmed);
    countDown(ougi.dodge);
    countDown(ougi.riverPlainBoost);
    countDown(ougi.absorbRanged);
    countDown(ougi.revealIntent);
    countDown(ougi.reinforceLimit);
    if (ougi.water && (ougi.water.turnsLeft -= 1) <= 0) {
        for (const [key, terrain] of ougi.water.original) {
            const [lane, depth] = key.split(',').map(Number);
            const cell = state.getCell(lane, depth);
            if (cell) cell.terrain = terrain;
        }
        ougi.water = null;
    }
    for (const followUp of ougi.followUps.slice()) {
        if (followUp.delay > 0) {
            followUp.delay -= 1;
            continue;
        }
        followUp.run();
        followUp.turnsLeft -= 1;
        if (followUp.turnsLeft <= 0) ougi.followUps.splice(ougi.followUps.indexOf(followUp), 1);
    }
}
