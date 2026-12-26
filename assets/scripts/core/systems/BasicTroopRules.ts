/**
 * 基本兵種出兵成本＋統率士氣（1227-b，數值出處：A 線 battle-deploy-cost-1226f 模擬）。
 * 兩項各一個旗標；只在正式對局開始時決定（BattleController.applyBasicTroopRules），教學戰不套。
 * 旗標關時所有數值與原本相同。不寫進存檔。
 */
export interface BasicTroopRuleFlags {
    /** 新出兵成本、鄉勇 1 兵 1 糧、我方每回合 5 支、代打留一個出兵口給主將 */
    deployCost: boolean;
    /** 小兵攻防血乘統率倍率、主將武智給士氣下限（敵我同一條） */
    leadStats: boolean;
}

/** 出貨開關 */
export const BASIC_TROOP_FLAGS: BasicTroopRuleFlags = { deployCost: true, leadStats: true };

export const BASIC_DEPLOY_PER_TURN = 5;
export const BASIC_MILITIA_TROOP_COST = 1;
export const BASIC_MILITIA_FOOD_COST = 1;

export interface BasicCostPreset {
    /** 城兵出兵成本倍率（乘在下面的基準表上） */
    readonly troopCostScale: number;
    /** 新成本開著時代打的快輸門檻（舊制仍讀 delegate-sortie.json 的 losingShareRate） */
    readonly losingShareRate: number;
    /** 新成本開著時代打的交戰過半門檻（舊制仍讀 delegate-sortie.json 的 clashAttritionRate） */
    readonly clashAttritionRate: number;
}

/** 甲／丁兩組數值（出處：A 線 battle-deploy-cost-1226f「出兵成本重調候選」） */
export const BASIC_COST_PRESETS: Readonly<Record<'jia' | 'ding', BasicCostPreset>> = {
    jia: { troopCostScale: 1.4, losingShareRate: 0.35, clashAttritionRate: 0.5 },
    ding: { troopCostScale: 2, losingShareRate: 0.5, clashAttritionRate: 0.6 },
};

/** 唯一的切換點：'ding'（丁，試玩中）或 'jia'（甲） */
export const BASIC_COST_PRESET: keyof typeof BASIC_COST_PRESETS = 'ding';

export const BASIC_COST = BASIC_COST_PRESETS[BASIC_COST_PRESET];

const scaled = (base: Readonly<Record<string, number>>, k: number): Readonly<Record<string, number>> =>
    Object.fromEntries(Object.entries(base).map(([type, cost]) => [type, Math.round(cost * k)]));

export const BASIC_UNIT_TROOP_COST: Readonly<Record<string, number>> = scaled({
    INFANTRY: 200, ARCHER: 250, PIKE: 250, SHIELD: 300, MEDIC: 200, CAVALRY: 500, NAVY: 500, SIEGE: 700,
}, BASIC_COST.troopCostScale);
export const BASIC_DEPLOY_FOOD_COST: Readonly<Record<string, number>> = {
    INFANTRY: 4, ARCHER: 5, PIKE: 5, SHIELD: 6, MEDIC: 5, CAVALRY: 8, NAVY: 9, SIEGE: 14,
};

/** 統率倍率：70 為 1，每點 0.5%，夾在 0.85～1.15 */
export function leadStatMultiplier(lea: number): number {
    return Math.max(0.85, Math.min(1.15, 1 + (lea - 70) * 0.005));
}

/** 整數算式（等同乘倍率後四捨五入），戰鬥結算不留浮點誤差 */
export function scaleByLead(value: number, lea: number): number {
    const permille = Math.max(850, Math.min(1150, 1000 + (lea - 70) * 5));
    return Math.floor((value * permille + 500) / 1000);
}

let matchDeployCost: boolean | null = null;

/** 本場實際用哪套成本（教學戰＝舊的）；離開戰場傳 null */
export function setMatchDeployCost(on: boolean | null): void {
    matchDeployCost = on;
}

/** 畫面顯示成本用：戰場上跟本場，其他地方跟出貨旗標 */
export function shownDeployCost(): boolean {
    return matchDeployCost ?? BASIC_TROOP_FLAGS.deployCost;
}

/** 主將武力 >87、智力 >88 各給小兵士氣下限 +10 */
export function leadMoraleFloor(str: number, int: number): number {
    return (str > 87 ? 10 : 0) + (int > 88 ? 10 : 0);
}
