// @spec-source → 諸侯決策層規格 §一、§三
/**
 * RuleBrain — 本機規則腦：看局勢單打分數挑命令（純函式、同步、不用亂數）。
 * 同一張局勢單永遠得到同一張命令單。
 */
import type { LocalLordBrain } from './LordBrain';
import type { LordOrder, LordOrderKind, LordOrderSheet, LordPolicy, LordReason } from './LordOrders';
import { LORD_SHEET_VERSION, type LordOption, type LordPersonalityKey, type LordSituation } from './LordSituation';
import type { LordRules } from './WorldState';

interface Pick { readonly score: number; readonly reason: LordReason; readonly amount?: number }

function weigh(s: LordSituation, o: LordOption, rules: LordRules): Pick | null {
    const p = (k: LordPersonalityKey): number => s.personality[k].level ?? 3;
    const food = s.strength.food.level ?? 3;
    const troops = s.strength.troops.level ?? 3;
    const near = s.neighbors.find((n) => n.lordId === o.targetLordId);
    const war = s.wars.find((w) => w.warId === o.warId);
    const threatened = s.cities.some((c) => c.besieged) || s.neighbors.some((n) => n.relation <= -50);
    const max = o.maxAmount ?? 0;
    switch (o.kind as LordOrderKind) {
        case 'declareWar':
            return { score: 2 * p('aggression') + p('ambition') - p('caution') + ((near?.grudge ?? 0) >= 40 ? p('grudge') : 0) + (near?.busyElsewhere ? 2 : 0), reason: (near?.grudge ?? 0) >= 40 ? 'grudge' : 'justCause', amount: Math.min(max, Math.max(rules.exec.minWarTroops, Math.floor(max * 0.8))) };
        case 'besiege': return { score: 4 + p('aggression'), reason: 'stronger' };
        case 'reinforce': return war?.role === 'defender' ? { score: 16, reason: 'underAttack', amount: max } : { score: 2 + p('ambition'), reason: 'opening', amount: Math.max(1, Math.floor(max / 2)) };
        case 'askAid': return { score: war?.role === 'defender' ? 13 : 5, reason: 'allyCalls' };
        case 'retreat': return war && war.ownTroops < rules.exec.minWarTroops * 2 ? { score: 12 + p('caution'), reason: 'heavyLoss' } : null;
        case 'peace': return war && s.season - war.sinceSeason >= 2 ? { score: 3 + p('caution'), reason: 'exhausted' } : null;
        case 'garrison': {
            const c = s.cities.find((x) => x.cityId === o.targetCityId);
            if (!c || (!c.besieged && (c.garrison ?? 0) >= rules.exec.minWarTroops * 2)) return null;
            return { score: c.besieged ? 15 : 5 + p('caution'), reason: c.besieged ? 'underAttack' : 'threatened', amount: Math.max(1, Math.floor(max / 3)) };
        }
        case 'recruit': return (troops >= 4 && !threatened) || food <= 2 ? null : { score: 6 - troops + p('ambition') + (threatened ? 2 : 0), reason: threatened ? 'threatened' : 'lowTroops', amount: Math.max(1, Math.floor(max / 2)) };
        case 'stockpile': return food >= 3 ? null : { score: 9 - 2 * food, reason: 'lowFood', amount: Math.max(1, Math.floor(max / 3)) };
        case 'reclaim': return { score: p('domestic') + (5 - food), reason: food <= 2 ? 'lowFood' : 'buildUp' };
        case 'drill': return (s.strength.fatigue.level ?? 1) >= 3 ? { score: 8, reason: 'recovering' } : { score: 2, reason: 'buildUp' };
        case 'pacify': return { score: p('benevolence'), reason: 'buildUp' };
        case 'fortify': return { score: p('caution'), reason: threatened ? 'threatened' : 'buildUp' };
        case 'seekTalent': return { score: p('talent') + ((s.strength.officers.level ?? 3) <= 2 ? 3 : 0) - 1, reason: 'talentWanted' };
        case 'alliance': return { score: 4 + p('honor') + (threatened ? 3 : 0), reason: 'seekFriend' };
        case 'gift': return (near?.relation ?? 0) > -50 && p('honor') >= 3 && (s.strength.gold.level ?? 1) >= 3 ? { score: p('honor') + (threatened ? 1 : 0), reason: 'seekFriend', amount: Math.max(1, Math.floor(max / 4)) } : null;
        case 'secretEnvoy': return { score: p('cunning') - 2, reason: 'seekFriend' };
        case 'breakAlliance': return p('honor') <= 1 && p('ambition') >= 5 && near !== undefined && (near.troopRatio ?? 0) >= 2 ? { score: 6, reason: 'stronger' } : null;
        default: return null;
    }
}

/** 一季只做一次的同類事：調兵的、花大錢的（兩條一起下，後面那條會超量被退） */
const GROUP: Partial<Record<LordOrderKind, string>> = { declareWar: 'troops', reinforce: 'troops', garrison: 'troops', recruit: 'gold', stockpile: 'gold', gift: 'gold' };

const FRIENDLY: readonly LordOrderKind[] = ['alliance', 'gift', 'secretEnvoy'];
const ENDS_WAR: readonly LordOrderKind[] = ['retreat', 'peace'];

function clashes(kind: LordOrderKind, onWar: readonly LordOrderKind[]): boolean {
    if (onWar.length === 0) return false;
    if (ENDS_WAR.includes(kind) || onWar.some((k) => ENDS_WAR.includes(k))) return true;
    return (kind === 'besiege' && onWar.includes('reinforce')) || (kind === 'reinforce' && onWar.includes('besiege'));
}

function policyOf(s: LordSituation, orders: readonly LordOrder[]): LordPolicy {
    if (s.wars.some((w) => w.role === 'defender')) return 'hold';
    const war = orders.find((o) => o.kind === 'declareWar');
    if (war) return war.reason === 'grudge' ? 'revenge' : 'expand';
    if (s.wars.length > 0) return 'expand';
    if (orders.some((o) => o.kind === 'alliance')) return 'ally';
    return (s.strength.fatigue.level ?? 1) >= 3 ? 'rest' : 'prepare';
}

/** warsPerSeason：一季可下幾道宣戰（一般諸侯 1；坐大中的霸主較多） */
export function decideLordOrders(s: LordSituation, rules: LordRules, warsPerSeason = 1): LordOrderSheet {
    const ranked = s.options
        .map((option) => ({ option, pick: weigh(s, option, rules) }))
        .filter((x): x is { option: LordOption; pick: Pick } => x.pick !== null && (x.pick.score > 0 || (warsPerSeason > 1 && x.option.kind === 'declareWar')))
        // 坐大中的霸主：出兵優先於固守
        .map((x) => (warsPerSeason > 1 && x.option.kind === 'declareWar' ? { ...x, pick: { ...x.pick, score: x.pick.score + 100, amount: Math.max(rules.exec.minWarTroops, Math.floor((x.pick.amount ?? 0) / warsPerSeason)) } } : x))
        .sort((a, b) => b.pick.score - a.pick.score || (a.option.optionId < b.option.optionId ? -1 : 1));
    const orders: LordOrder[] = [];
    const officers = new Set<string>();
    const kinds = new Set<string>();
    // 一張單上的錢糧要一起算，否則後面的命令付不出來會被退
    let gold = s.strength.gold.value ?? 0;
    let food = s.strength.food.value ?? 0;
    // 同一場仗：退兵、議和不跟別的命令並下；增援和圍城只挑一個
    const touched = new Map<string, LordOrderKind[]>();
    for (const { option, pick } of ranked) {
        if (orders.length >= rules.maxOrders + warsPerSeason - 1) break;
        const onWar = option.warId === undefined ? [] : touched.get(option.warId) ?? [];
        if (clashes(option.kind as LordOrderKind, onWar)) continue;
        // 同一家不能一邊示好一邊宣戰
        const friendly = FRIENDLY.includes(option.kind as LordOrderKind);
        if (orders.some((o) => o.targetLordId === option.targetLordId && (friendly ? o.kind === 'declareWar' : option.kind === 'declareWar' && FRIENDLY.includes(o.kind)))) continue;
        const group = GROUP[option.kind as LordOrderKind] ?? option.kind;
        const extraWar = warsPerSeason > 1 && option.kind === 'declareWar' && orders.filter((o) => o.kind === 'declareWar').length < warsPerSeason && orders.some((o) => o.kind === 'declareWar');
        if (kinds.has(group) && !extraWar) continue;
        const officerId = option.officerIds.find((o) => !officers.has(o));
        if (option.officerIds.length > 0 && officerId === undefined) continue;
        let amount = pick.amount;
        let goldCost = option.cost.gold ?? 0;
        if (option.kind === 'recruit') {
            amount = Math.min(amount!, Math.floor(gold / rules.exec.goldPerTroop));
            if (amount < 100) continue;
            goldCost = Math.ceil(amount * rules.exec.goldPerTroop);
        } else if (option.kind === 'stockpile' || option.kind === 'gift') {
            amount = Math.min(amount!, gold);
            if (amount <= 0 || gold < (option.kind === 'gift' ? 200 : 100)) continue;
            goldCost = amount;
        }
        const foodCost = option.kind === 'declareWar' || option.kind === 'reinforce' ? Math.ceil(amount! * rules.exec.foodPerTroop)
            : option.kind === 'besiege' ? option.cost.food ?? 0 : 0;
        if (goldCost > gold || foodCost > food) continue;
        gold -= goldCost;
        food -= foodCost;
        if (officerId) officers.add(officerId);
        kinds.add(group);
        if (option.warId !== undefined) touched.set(option.warId, [...onWar, option.kind as LordOrderKind]);
        orders.push({
            optionId: option.optionId, kind: option.kind as LordOrderKind, officerId,
            targetLordId: option.targetLordId, targetCityId: option.targetCityId, warId: option.warId,
            amount, reason: pick.reason,
        });
    }
    // 宣戰排第一個執行：募兵、圍城、收兵之後門檻會變，排後面會被退
    orders.sort((a, b) => Number(b.kind === 'declareWar') - Number(a.kind === 'declareWar'));
    return { version: LORD_SHEET_VERSION, season: s.season, lordId: s.lordId, policy: policyOf(s, orders), orders, source: { brain: 'local', version: '1' } };
}

export function createRuleBrain(rules: LordRules): LocalLordBrain {
    return {
        kind: 'local',
        version: '1',
        decideNow: (situation) => decideLordOrders(situation, rules),
        decide: async (situation) => decideLordOrders(situation, rules),
    };
}
