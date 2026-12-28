/**
 * CityStatusFake — 城況頁與城市經驗升級卡的假資料與純函式（v66，不接雲端、不碰存檔）。
 *
 * TODO(cloud-calc)：城市經驗、本季加成、九項數值、規模與升級條件目前都是示意值，
 * 之後由雲端結算取代 buildFakeCityStatus()。畫面不自己算數字，一律由這裡的函式取值。
 * 這裡的函式都是純函式，不載入引擎，給顯示層與測試共用。
 */

/** 規模五階：殘破小鎮 → 小城 → 中城 → 大城 → 都城（由低到高） */
export type CityTier = 'ruin' | 'small' | 'mid' | 'large' | 'capital';
/** 規模由低到高的順序 */
export const TIER_ORDER: readonly CityTier[] = ['ruin', 'small', 'mid', 'large', 'capital'];
/** 升級階段：殘破小鎮→小城、小城→中城、中城→大城、大城→都城；都城為 max */
export type UpgradeStage = 'toSmall' | 'toMid' | 'toLarge' | 'toCapital' | 'max';
export type StatKey =
    | 'livelihood' | 'construction' | 'order'
    | 'fertility' | 'fishing' | 'livestock'
    | 'commerce' | 'dining' | 'tools';

/** 九項的顯示順序與所屬小組（小組標題：民政、產糧、生財） */
export const STAT_ORDER: readonly StatKey[] = [
    'livelihood', 'construction', 'order',
    'fertility', 'fishing', 'livestock',
    'commerce', 'dining', 'tools',
];
export const STAT_GROUP: Record<StatKey, string> = {
    livelihood: '民政', construction: '民政', order: '民政',
    fertility: '產糧', fishing: '產糧', livestock: '產糧',
    commerce: '生財', dining: '生財', tools: '生財',
};
export const STAT_LABEL_ZH: Record<StatKey, string> = {
    livelihood: '民生', construction: '建設', order: '治安',
    fertility: '土地肥沃', fishing: '漁業', livestock: '畜牧打獵',
    commerce: '商業', dining: '餐飲', tools: '工具產業',
};
export const TIER_NAME_ZH: Record<CityTier, string> = { ruin: '殘破小鎮', small: '小城', mid: '中城', large: '大城', capital: '都城' };
/** 治安低於此值時升級暫停 */
export const ORDER_PAUSE_BELOW = 30;

export interface CityStatusStage {
    readonly stage: UpgradeStage;
    readonly target: CityTier | null;
    readonly expNeed: number;
    readonly conditions: readonly StatCondition[];
    readonly costSilver: number;
    readonly costGrain: number;
    /** 升後效果：i18n 鍵＋中文備援 */
    readonly afterKey: string;
    readonly afterZh: string;
}

export interface StatCondition {
    readonly stat: StatKey;
    readonly need: number;
}

export interface SeasonGainPart {
    readonly label: string;
    readonly value: number;
}

export interface Contributor {
    readonly name: string;
    readonly kind: 'general' | 'citizen';
    readonly task: string;
    readonly amount: number;
}

export interface CityStatusFake {
    readonly id: string;
    readonly name: string;
    readonly tier: CityTier;
    readonly pop: number;
    readonly besieged: boolean;
    /** 城市經驗目前值（上限由升級階段決定） */
    readonly expCurrent: number;
    /** 本季經驗加成 */
    readonly seasonGain: readonly SeasonGainPart[];
    readonly contributors: readonly Contributor[];
    /** 九項數值 0–100 */
    readonly stats: Readonly<Record<StatKey, number>>;
}

const STAGE_RULES: Record<Exclude<UpgradeStage, 'max'>, CityStatusStage> = {
    // 暫定數值（示意）：殘破小鎮→小城的經驗與花費尚未定案，之後由雲端／策劃給值（TODO(cloud-calc)）
    toSmall: {
        stage: 'toSmall', target: 'small', expNeed: 40, conditions: [],
        costSilver: 300, costGrain: 100,
        afterKey: 'city.status.after.toSmall', afterZh: '多開 3 個官位',
    },
    toMid: {
        stage: 'toMid', target: 'mid', expNeed: 100, conditions: [],
        costSilver: 800, costGrain: 300,
        afterKey: 'city.status.after.toMid', afterZh: '多開 1 個官位、城牆換土牆',
    },
    toLarge: {
        stage: 'toLarge', target: 'large', expNeed: 200,
        conditions: [{ stat: 'commerce', need: 70 }],
        costSilver: 2000, costGrain: 800,
        afterKey: 'city.status.after.toLarge', afterZh: '多開 3 個官位、城牆換磚牆、名產 生絲→錦緞',
    },
    toCapital: {
        stage: 'toCapital', target: 'capital', expNeed: 300,
        conditions: [{ stat: 'construction', need: 75 }, { stat: 'livelihood', need: 70 }],
        costSilver: 5000, costGrain: 2000,
        afterKey: 'city.status.after.toCapital', afterZh: '多開 3 個官位、城牆換城樓、名產再升一級',
    },
};

/** 城的規模 → 升級階段（純函式） */
export function stageOf(tier: CityTier): UpgradeStage {
    if (tier === 'ruin') return 'toSmall';
    if (tier === 'small') return 'toMid';
    if (tier === 'mid') return 'toLarge';
    if (tier === 'large') return 'toCapital';
    return 'max';
}

/** 階段規則；都城回 null */
export function stageRule(tier: CityTier): CityStatusStage | null {
    const s = stageOf(tier);
    return s === 'max' ? null : STAGE_RULES[s];
}

/** 九項數值：卡片與九項區共用的唯一來源 */
export function statValue(city: CityStatusFake, key: StatKey): number {
    return city.stats[key];
}

export interface NineStatRow {
    readonly key: StatKey;
    readonly group: string;
    readonly value: number;
    /** 最強標星、最弱標「可加強」；全部相等時都不標 */
    readonly tag: 'strong' | 'weak' | null;
}

export function statRows(city: CityStatusFake): NineStatRow[] {
    const vals = STAT_ORDER.map((k) => statValue(city, k));
    const max = Math.max(...vals);
    const min = Math.min(...vals);
    const strongest = STAT_ORDER.find((k) => statValue(city, k) === max);
    const weakest = STAT_ORDER.find((k) => statValue(city, k) === min);
    return STAT_ORDER.map((k) => {
        let tag: NineStatRow['tag'] = null;
        if (max !== min) {
            if (k === strongest) tag = 'strong';
            else if (k === weakest) tag = 'weak';
        }
        return { key: k, group: STAT_GROUP[k], value: statValue(city, k), tag };
    });
}

export interface ConditionCheck extends StatCondition {
    readonly have: number;
    readonly gap: number;
    readonly done: boolean;
}

export interface UpgradeChecklist {
    readonly stage: UpgradeStage;
    readonly expNeed: number;
    readonly expCurrent: number;
    readonly expDone: boolean;
    readonly conditions: readonly ConditionCheck[];
    /** 未達成的項目數（經驗＋條件） */
    readonly remaining: number;
    readonly allDone: boolean;
    readonly costSilver: number;
    readonly costGrain: number;
}

/** 升級卡的全部資料；都城回 null（卡片改顯示「已是最高規模」） */
export function upgradeChecklist(city: CityStatusFake): UpgradeChecklist | null {
    const rule = stageRule(city.tier);
    if (!rule) return null;
    const conditions: ConditionCheck[] = rule.conditions.map((c) => {
        const have = statValue(city, c.stat);
        return { ...c, have, gap: Math.max(0, c.need - have), done: have >= c.need };
    });
    const expDone = city.expCurrent >= rule.expNeed;
    const remaining = (expDone ? 0 : 1) + conditions.filter((c) => !c.done).length;
    return {
        stage: rule.stage,
        expNeed: rule.expNeed,
        expCurrent: city.expCurrent,
        expDone,
        conditions,
        remaining,
        allDone: remaining === 0,
        costSilver: rule.costSilver,
        costGrain: rule.costGrain,
    };
}

/** 卡片標題：升為 X 還差 N 項；都城無標題 */
export function upgradeHeadline(city: CityStatusFake): string | null {
    const cl = upgradeChecklist(city);
    const rule = stageRule(city.tier);
    if (!cl || !rule || !rule.target) return null;
    return `升為${TIER_NAME_ZH[rule.target]}還差 ${cl.remaining} 項`;
}

export type UpgradeButton = 'hidden' | 'upgrade' | 'max' | 'paused';

/**
 * 拇指區按鈕：都城→max；被圍或治安太低→paused；全部達成→upgrade（由玩家按，不自動升）；其餘隱藏。
 */
export function upgradeButton(city: CityStatusFake): UpgradeButton {
    if (city.tier === 'capital') return 'max';
    if (city.besieged || statValue(city, 'order') < ORDER_PAUSE_BELOW) return 'paused';
    const cl = upgradeChecklist(city);
    return cl && cl.allDone ? 'upgrade' : 'hidden';
}

export function seasonGainTotal(city: CityStatusFake): number {
    return city.seasonGain.reduce((sum, p) => sum + p.value, 0);
}

/** 「本季 +N：項目 X、項目 Y…」用的摘要字串 */
export function seasonGainSummary(city: CityStatusFake): string {
    const parts = city.seasonGain.map((p) => `${p.label} ${p.value}`).join('、');
    return `本季 +${seasonGainTotal(city)}：${parts}`;
}

/** 點開後列出的做事人（最多 n 位，依數量高到低） */
export function topContributors(city: CityStatusFake, n = 3): Contributor[] {
    return [...city.contributors].sort((a, b) => b.amount - a.amount).slice(0, n);
}

/** 假資料：襄陽（中城）。TODO(cloud-calc)：之後改由雲端結算給值。 */
export function buildFakeCityStatus(tier: CityTier = 'mid'): CityStatusFake {
    return {
        id: 'xiangyang',
        name: '襄陽',
        tier,
        pop: 42000,
        besieged: false,
        expCurrent: 62,
        seasonGain: [
            { label: '務農', value: 6 },
            { label: '經商', value: 7 },
            { label: '建造', value: 5 },
        ],
        contributors: [
            { name: '諸葛瑾', kind: 'general', task: '經商', amount: 7 },
            { name: '糜竺', kind: 'general', task: '經商', amount: 4 },
            { name: '市民甲', kind: 'citizen', task: '務農', amount: 3 },
            { name: '工匠乙', kind: 'citizen', task: '建造', amount: 5 },
        ],
        stats: {
            livelihood: 66, construction: 62, order: 71,
            fertility: 58, fishing: 44, livestock: 49,
            commerce: 55, dining: 63, tools: 52,
        },
    };
}
