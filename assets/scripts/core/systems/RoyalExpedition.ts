// @spec-source → 外交盟軍援兵請援與諸侯派兵決策規格書.md §5.3 君主親征（使用者裁決，暫定）；doc_spec_1596
/**
 * RoyalExpedition — 君主親征判定（純邏輯，不依賴 cc）
 *
 * 盟友派兵時，同時滿足條件才有機率由君主本人親征，取代挑人結果。
 * 親征要先過 §5.1 答應（aidAccepted），才擲機率。
 * 君主派過後進入冷卻（cooldownSeasons 季），冷卻期間不會再親征。
 * 數值全在 resources/data/royal-expedition-config.json。
 *
 * AllyAidDecision 接法：先算出挑人結果，再呼叫 evaluateRoyalExpedition；
 * status === 'rolled' 且 go === true 時，君主本人取代挑人結果，並套用 royalCooldownAfterDispatch()。
 * 這是先放的暫定介面，等另一張卡合併 AllyAidDecision 後再對齊。
 */
import royalConfigJson from '../../../resources/data/royal-expedition-config.json';

export interface RoyalExpeditionConfig {
    minRelation: number;
    minAllianceSeasons: number;
    minHonor: number;
    maxCaution: number;
    minTroops: number;
    pRoyal: {
        base: number;
        relationWeightPer100: number;
        honorWeightPer100: number;
        min: number;
        max: number;
    };
    cooldownSeasons: number;
}

export const ROYAL_EXPEDITION_CONFIG = royalConfigJson as RoyalExpeditionConfig;

export interface RoyalExpeditionInput {
    /** 邦交（0～100） */
    relation: number;
    /** 結盟已滿幾季 */
    allianceSeasons: number;
    /** 君主 honor */
    honor: number;
    /** 君主 caution */
    caution: number;
    /** 君主兵力 */
    troops: number;
    /** 君主忙於戰事 */
    busy: boolean;
    /** 君主剩餘冷卻季數（0 表示可出動） */
    cooldownLeft: number;
    /** §5.1 答應已通過 */
    aidAccepted: boolean;
}

export type RoyalBlockReason =
    | 'relation'
    | 'alliance'
    | 'honor'
    | 'caution'
    | 'troops'
    | 'busy'
    | 'cooldown'
    | 'notAccepted';

export type RoyalExpeditionResult =
    | { status: 'blocked'; reason: RoyalBlockReason }
    | { status: 'rolled'; pRoyal: number; go: boolean };

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** pRoyal = clamp(base + (relation−minRelation)/100×relationWeight + (honor−minHonor)/100×honorWeight, min, max) */
export function royalChance(relation: number, honor: number, cfg: RoyalExpeditionConfig = ROYAL_EXPEDITION_CONFIG): number {
    const p = cfg.pRoyal;
    const raw = p.base
        + ((relation - cfg.minRelation) / 100) * p.relationWeightPer100
        + ((honor - cfg.minHonor) / 100) * p.honorWeightPer100;
    return clamp(raw, p.min, p.max);
}

/** 條件不符回傳 blocked（不擲骰）；條件與答應都過才擲一次 rng，rng() < pRoyal 即親征 */
export function evaluateRoyalExpedition(
    input: RoyalExpeditionInput,
    rng: () => number,
    cfg: RoyalExpeditionConfig = ROYAL_EXPEDITION_CONFIG,
): RoyalExpeditionResult {
    if (input.relation < cfg.minRelation) return { status: 'blocked', reason: 'relation' };
    if (input.allianceSeasons < cfg.minAllianceSeasons) return { status: 'blocked', reason: 'alliance' };
    if (input.honor < cfg.minHonor) return { status: 'blocked', reason: 'honor' };
    if (input.caution > cfg.maxCaution) return { status: 'blocked', reason: 'caution' };
    if (input.troops < cfg.minTroops) return { status: 'blocked', reason: 'troops' };
    if (input.busy) return { status: 'blocked', reason: 'busy' };
    if (input.cooldownLeft > 0) return { status: 'blocked', reason: 'cooldown' };
    if (!input.aidAccepted) return { status: 'blocked', reason: 'notAccepted' };

    const pRoyal = royalChance(input.relation, input.honor, cfg);
    return { status: 'rolled', pRoyal, go: rng() < pRoyal };
}

/** 君主派出親征後的冷卻季數 */
export function royalCooldownAfterDispatch(cfg: RoyalExpeditionConfig = ROYAL_EXPEDITION_CONFIG): number {
    return cfg.cooldownSeasons;
}

/** 每季推進一次冷卻，不會小於 0 */
export function tickRoyalCooldown(cooldownLeft: number): number {
    return Math.max(0, cooldownLeft - 1);
}
