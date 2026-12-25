// @spec-source → 奧義系統.md (doc_spec_0030)；「照文字改效果」(2026-12-25 使用者裁定)
/**
 * OugiLiteralEffects — 第二批「文字怎麼寫、效果就怎麼做」的個人奧義。
 * 全隊增益、敵方減益、自身爆發、團隊回復四個家族由 BattleSkillDispatcher 依 ultimateId 另外套用，
 * 這裡只決定施放當下的部分；`textOnly` 代表文字沒有寫傷害，就不再附送傷害。
 *
 * Unity 對照：同 OugiTextEffects，Dictionary<ultimateId, IAbilityEffect> 的另一半。
 */
import { StatusEffect } from '../../core/config/Constants';
import type { TroopUnit } from '../../core/models/TroopUnit';
import { clearMorale } from '../shared/Morale';
import { BattleSkillDamageResolver } from '../skills/BattleSkillDamageResolver';
import { resolveBattleSkillProfile } from '../skills/BattleSkillProfiles';
import {
    buff, burnAll, done, echo, foesOf, forwardOf, guardTurns, hasteAllies, hit, lowestHp, noTarget, opponentOf, retreat, selfUnit,
    type OugiDelta, type OugiEffect, type OugiEffectInput,
} from './OugiTextEffects';

/** 倍率都是「這招原本打一下」的幾倍；比例是最大兵力 */
export const OUGI_LITERAL_PARAMS = {
    crit: 1.5,
    slashDepth: 3, slashMult: 1, twiceMult: 1,
    halberdHits: 3, halberdMult: 0.6,
    snipeMult: 2,
    gateCells: 5, gateMult: 0.8,
    raidHits: 7, raidMult: 0.35, raidHeal: 0.05,
    roarDepth: 3, roarPush: 2,
    fullStormMult: 0.6, silenceTurns: 3,
    ghostMult: 0.7, dazeMiss: 0.5, dazeTurns: 1,
    brandPct: 0.12, brandTurns: 2,
    campfirePct: 0.15, campfireTurns: 3,
    skyfirePct: 0.12, skyfireTurns: 3,
    chainJumps: 5, chainMult: 0.6,
    markBonus: 0.3, markTurns: 2,
    selfBoostTurns: { 'ult-lu-bu-3': 2, 'ult-guan-yu-5': 3 } as Readonly<Record<string, number>>,
    guardRatio: 0.3, guardFloor: 0.3, guardTurns: 3,
    fireproofTurns: 3,
    firstStrikeBonus: 0.5,
    revealTurns: 2,
    /** 每打一下最多扣目標最大兵力的幾成；大範圍與多段的招不封頂會一次清場 */
    hitCap: {
        'ult-guan-yu-1': 0.6, 'ult-cao-zhi-4': 0.25, 'ult-zhuge-liang-5': 0.6, 'ult-cao-zhi-5': 0.35, 'ult-zhao-yun-3': 0.15, 'ult-zhou-yu-3': 0.6,
    } as Record<string, number>,
};
const L = OUGI_LITERAL_PARAMS;

const textOnly: OugiEffect = (i) => done(i, [], ['text-only']);

/** 依這招原本的傷害公式打一下，再乘倍率 */
function strike(i: OugiEffectInput, unit: TroopUnit, mult: number, deltas: OugiDelta[]): void {
    const profile = resolveBattleSkillProfile(i.request.battleSkillId);
    const caster = i.context.getCasterGeneral(i.faction);
    if (!profile || !caster || unit.isDead()) return;
    const base = new BattleSkillDamageResolver().resolveDamage({ ...profile, hitStageMultipliers: undefined }, caster, unit, i.context, 0, 0, i.request.ultimateAttack);
    const cap = L.hitCap[i.request.ultimateId ?? ''];
    const damage = cap === undefined ? base * mult : Math.min(base * mult, unit.getEffectiveMaxHp() * cap);
    hit(i, unit, Math.max(1, Math.floor(damage)), deltas);
}

function strikeAll(i: OugiEffectInput, units: TroopUnit[], mult: number, line: string): ReturnType<OugiEffect> {
    if (!units.length) return noTarget(i);
    const deltas: OugiDelta[] = [];
    for (const unit of units) strike(i, unit, mult, deltas);
    return done(i, deltas, [line]);
}

/** 由近到遠；同距離依路線 */
function byDistance(i: OugiEffectInput, units: TroopUnit[]): TroopUnit[] {
    const self = selfUnit(i);
    if (!self) return units;
    const far = (u: TroopUnit) => Math.abs(u.lane - self.lane) + Math.abs(u.depth - self.depth);
    return units.sort((a, b) => far(a) - far(b) || (a.id < b.id ? -1 : 1));
}

/** 前方範圍：以施放者面前、或最近敵軍那一排起算，左右各一路、往後 depth 排 */
function frontFan(i: OugiEffectInput, depth: number, side: number): TroopUnit[] {
    const lead = byDistance(i, foesOf(i))[0];
    if (!lead) return [];
    const dir = forwardOf(i.faction);
    return foesOf(i).filter((u) => Math.abs(u.lane - lead.lane) <= side && (u.depth - lead.depth) * dir >= 0 && (u.depth - lead.depth) * dir < depth);
}

const luBu1: OugiEffect = (i) => {
    const line = frontFan(i, 2, 0);
    if (!line.length) return noTarget(i);
    const deltas: OugiDelta[] = [];
    for (let n = 0; n < L.halberdHits; n++) for (const unit of line) strike(i, unit, L.halberdMult, deltas);
    return done(i, deltas, ['halberd']);
};

const luBu2: OugiEffect = (i) => {
    const target = lowestHp(foesOf(i), i.request.targetUnitUid);
    return target ? strikeAll(i, [target], L.snipeMult * L.crit, 'snipe') : noTarget(i);
};

/** 全屬性提升：攻擊倍率由自身爆發給，這裡補上防禦與移動 */
const selfBoost: OugiEffect = (i) => {
    const self = selfUnit(i);
    if (!self) return noTarget(i);
    const deltas: OugiDelta[] = [];
    const turns = guardTurns(i, L.selfBoostTurns[i.request.ultimateId ?? ''] ?? 2);
    buff(i, self, StatusEffect.Fortified, turns, deltas);
    buff(i, self, StatusEffect.Haste, turns, deltas);
    return done(i, deltas, ['self-boost']);
};

const luBu4: OugiEffect = (i) => {
    const self = selfUnit(i);
    const lead = byDistance(i, foesOf(i))[0];
    if (!self || !lead) return noTarget(i);
    buff(i, self, StatusEffect.Haste, guardTurns(i, 1), []);
    return strikeAll(i, foesOf(i).filter((u) => u.lane === lead.lane), 1, 'charge');
};

const zhangFei1: OugiEffect = (i) => {
    const dir = forwardOf(opponentOf(i.faction));
    // 最後排先退，才不會擋住前面的人
    const front = frontFan(i, L.roarDepth, 1).sort((a, b) => (a.depth - b.depth) * dir);
    if (!front.length) return noTarget(i);
    const deltas: OugiDelta[] = [];
    for (const unit of front) {
        retreat(i, unit, L.roarPush);
        unit.isShieldWallActive = false;
        buff(i, unit, StatusEffect.Stun, 1, deltas);
    }
    return done(i, deltas, ['roar']);
};

const zhaoYun3: OugiEffect = (i) => {
    if (!foesOf(i).length) return noTarget(i);
    const self = selfUnit(i);
    const deltas: OugiDelta[] = [];
    for (let n = 0; n < L.raidHits; n++) {
        const target = lowestHp(foesOf(i), null);
        if (!target) break;
        strike(i, target, L.raidMult, deltas);
        if (target.isDead() && self) i.context.healUnit(self, Math.floor(self.getEffectiveMaxHp() * L.raidHeal), i.faction);
    }
    return done(i, deltas, ['raid']);
};

const caoZhi4: OugiEffect = (i) => {
    const area = frontFan(i, 2, 1);
    if (!area.length) return noTarget(i);
    const deltas: OugiDelta[] = [];
    for (const mult of [L.twiceMult, L.twiceMult * L.crit]) for (const unit of area) strike(i, unit, mult, deltas);
    return done(i, deltas, ['twice']);
};

const caoZhi5: OugiEffect = (i) => {
    const foes = foesOf(i);
    for (const unit of foes) i.state.ougi.charmed.set(unit.id, guardTurns(i, L.dazeTurns));
    i.state.ougi.charmMissChance = L.dazeMiss;
    return strikeAll(i, foes, L.ghostMult, 'daze');
};

function silence(i: OugiEffectInput): void {
    i.state.ougi.silenced.set(opponentOf(i.faction), L.silenceTurns);
}

const zhugeLiang5: OugiEffect = (i) => { silence(i); return strikeAll(i, foesOf(i), L.fullStormMult, 'storm'); };
const diaoChan5: OugiEffect = (i) => { silence(i); return textOnly(i); };

const burn = (pct: () => number, turns: () => number): OugiEffect => (i) => {
    if (!foesOf(i).length) return noTarget(i);
    echo(i, turns(), (again) => burnAll(again, pct()));
    return done(i, [], ['burn']);
};

const zhouYu3: OugiEffect = (i) => {
    const first = byDistance(i, foesOf(i))[0];
    if (!first) return noTarget(i);
    const chain = [first];
    for (let n = 0; n < L.chainJumps; n++) {
        const last = chain[chain.length - 1];
        const next = foesOf(i).find((u) => chain.indexOf(u) < 0 && Math.abs(u.lane - last.lane) <= 1 && Math.abs(u.depth - last.depth) <= 1);
        if (!next) break;
        chain.push(next);
    }
    return strikeAll(i, chain, L.chainMult, `chain:${chain.length}`);
};

const withHaste: OugiEffect = (i) => { echo(i, 3, hasteAllies); return textOnly(i); };

const liuBei5: OugiEffect = (i) => {
    echo(i, 2, hasteAllies);
    for (const unit of foesOf(i)) i.state.ougi.marks.set(unit.id, { faction: i.faction, bonus: L.firstStrikeBonus, turnsLeft: guardTurns(i, 1) });
    return textOnly(i);
};

const zhaoYun4: OugiEffect = (i) => {
    i.state.ougi.guardians.set(i.faction, { ratio: L.guardRatio, floorPct: L.guardFloor, turnsLeft: guardTurns(i, L.guardTurns) });
    return textOnly(i);
};

const guoJia4: OugiEffect = (i) => {
    const dir = forwardOf(i.faction);
    const foes = foesOf(i);
    const rear = Math.max(...foes.map((u) => u.depth * dir));
    return strikeAll(i, foes.filter((u) => u.depth * dir === rear), 1, 'rear');
};

const campfire = burn(() => L.campfirePct, () => L.campfireTurns);
const zhugeLiang3: OugiEffect = (i) => {
    const result = campfire(i);
    if (result.applied) i.state.ougi.fireproof.set(i.faction, guardTurns(i, L.fireproofTurns));
    return result;
};

/** 使用者 2026-12-25 裁定：保留原本的傷害，再補上文字寫的效果（傷害走共用戰法，這裡只做補上的部分） */
export const OUGI_ADDED_EFFECTS: Readonly<Record<string, (i: OugiEffectInput) => void>> = {
    // 精力回復由共用戰法做，這裡只補疾行
    'ult-cao-cao-4': (i) => echo(i, 3, hasteAllies),
    'ult-lu-bu-3': (i) => { selfBoost(i); },
    'ult-guo-jia-5': (i) => { i.state.ougi.revealIntent.set(i.faction, L.revealTurns); },
    'ult-sima-yi-4': (i) => { for (const unit of foesOf(i)) { unit.shield = 0; if (unit.morale > 0) clearMorale(unit); } },
    'ult-sun-quan-1': (i) => {
        const target = byDistance(i, foesOf(i))[0];
        if (target) i.state.ougi.marks.set(target.id, { faction: i.faction, bonus: L.markBonus, turnsLeft: guardTurns(i, L.markTurns) });
    },
};

export const OUGI_LITERAL_EFFECTS: Readonly<Record<string, OugiEffect>> = {
    'ult-guan-yu-1': (i) => strikeAll(i, frontFan(i, L.slashDepth, 1), L.slashMult, 'slash'),
    'ult-guan-yu-2': (i) => strikeAll(i, frontFan(i, L.gateCells, 0), L.gateMult, 'gates'),
    'ult-guan-yu-5': selfBoost,
    'ult-lu-bu-1': luBu1,
    'ult-lu-bu-2': luBu2,
    'ult-lu-bu-4': luBu4,
    'ult-zhang-fei-1': zhangFei1,
    'ult-zhao-yun-3': zhaoYun3,
    'ult-zhuge-liang-3': zhugeLiang3,
    'ult-zhuge-liang-5': zhugeLiang5,
    'ult-cao-zhi-4': caoZhi4,
    'ult-cao-zhi-5': caoZhi5,
    'ult-guo-jia-4': guoJia4,
    'ult-zhou-yu-1': burn(() => L.brandPct, () => L.brandTurns),
    'ult-zhou-yu-3': zhouYu3,
    'ult-zhou-yu-4': withHaste,
    'ult-zhou-yu-5': burn(() => L.skyfirePct, () => L.skyfireTurns),
    'ult-liu-bei-5': liuBei5,
    'ult-diao-chan-5': diaoChan5,
    // 文字沒寫傷害、治療或暈眩，不再附送
    'ult-cao-cao-1': textOnly,
    'ult-sun-quan-4': textOnly,
    'ult-zhao-yun-4': zhaoYun4,
    'ult-zhao-yun-1': textOnly,
    'ult-guan-yu-4': textOnly,
    'ult-zhang-fei-2': textOnly,
    'ult-zhang-fei-4': textOnly,
    'ult-diao-chan-3': textOnly,
    'ult-cao-zhi-3': textOnly,
    'ult-sima-yi-5': textOnly,
    'ult-sun-quan-2': textOnly,
    'ult-liu-bei-1': textOnly,
    'ult-liu-bei-2': textOnly,
    'ult-liu-bei-3': textOnly,
};
