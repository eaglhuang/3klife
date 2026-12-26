// @spec-source → 諸侯決策層規格（mailbox/specs/20261227-諸侯決策層規格.md）§二
/**
 * LordSituation — 局勢單：某位諸侯這一季「應該知道」的事（純型別與常數，不依賴引擎、不讀寫存檔）。
 * 客戶端、中台、裝置端模型共用同一份；欄位名定了就少改，要改就加版本號。
 * Unity 對照：一個可序列化的 DTO。
 */
export const LORD_SHEET_VERSION = 1;

/** 0～100 分五級：1 很低 … 5 很高；切點放資料檔 lord-brain.v1.json */
export type LordGrade = 1 | 2 | 3 | 4 | 5;

export interface LordGraded {
    /** 原值；這一家沒有這項資料時 null */
    readonly value: number | null;
    readonly level: LordGrade | null;
}

/** 前七項沿用 lord-personality.json 原有的軸，後四項補在同一個檔 */
export const LORD_PERSONALITY_KEYS = [
    'aggression', 'ambition', 'greed', 'honor', 'cunning', 'charm', 'caution',
    'benevolence', 'domestic', 'talent', 'grudge',
] as const;
export type LordPersonalityKey = typeof LORD_PERSONALITY_KEYS[number];

export const LORD_STRENGTH_KEYS = ['gold', 'food', 'troops', 'morale', 'order', 'cities', 'officers', 'fatigue'] as const;
export type LordStrengthKey = typeof LORD_STRENGTH_KEYS[number];

export interface LordCityView {
    readonly cityId: string;
    readonly isHome: boolean;
    readonly besieged: boolean;
    readonly garrison: number | null;
}

export interface LordNeighborView {
    /** 勢力 id；玩家是 'player' */
    readonly lordId: string;
    /** 邦交 -100～100 */
    readonly relation: number;
    /** 自己兵力 ÷ 對方兵力；看不出來時 null（局勢單不偷看對方底牌） */
    readonly troopRatio: number | null;
    readonly allied: boolean;
    readonly atWarWithMe: boolean;
    /** 他正在跟別人打 */
    readonly busyElsewhere: boolean;
    /** 舊仇 0～100 */
    readonly grudge: number;
    readonly borderCityIds: readonly string[];
}

export type LordWarRole = 'attacker' | 'defender' | 'ally';

export interface LordWarView {
    /** 戰事紀錄編號；季末演出也用這個編號 */
    readonly warId: string;
    readonly role: LordWarRole;
    readonly enemyLordId: string;
    readonly cityId: string;
    readonly sinceSeason: number;
    readonly ownTroops: number;
    readonly enemyTroops: number | null;
}

export interface LordEnvoyView {
    readonly officerId: string;
    readonly toLordId: string;
    readonly returnSeason: number;
}

export interface LordPastOrder {
    readonly kind: string;
    readonly targetLordId?: string;
    readonly targetCityId?: string;
    readonly outcome: 'done' | 'failed' | 'rejected';
}

export interface LordWorldView {
    readonly weather: string | null;
    readonly harvest: 'bad' | 'normal' | 'good' | null;
    readonly disasters: readonly string[];
    readonly events: readonly string[];
}

export interface LordCost {
    readonly gold?: number;
    readonly food?: number;
    readonly troops?: number;
}

/** 執行層先算好「這季做得到的事」；腦袋只能從這裡挑 */
export interface LordOption {
    readonly optionId: string;
    /** LordOrderKind（定義在 LordOrders） */
    readonly kind: string;
    readonly targetLordId?: string;
    readonly targetCityId?: string;
    /** 增援、退兵、圍城、求援指的是哪一場仗 */
    readonly warId?: string;
    /** 可以派的人；不用派人的命令給空陣列 */
    readonly officerIds: readonly string[];
    /** 要填用量的命令（徵兵、囤糧、送禮…）最多能填多少 */
    readonly maxAmount?: number;
    /** 以 maxAmount 全額（或固定花費）計 */
    readonly cost: LordCost;
}

export interface LordSituation {
    readonly version: typeof LORD_SHEET_VERSION;
    /** totalSeasonsElapsed */
    readonly season: number;
    readonly year: number;
    readonly seasonOfYear: 1 | 2 | 3 | 4;
    readonly lordId: string;
    /** 局勢分級後的組合鍵：先查快取用；同樣的局勢得到同樣的鍵 */
    readonly bucketKey: string;
    readonly personality: Readonly<Record<LordPersonalityKey, LordGraded>>;
    readonly strength: Readonly<Record<LordStrengthKey, LordGraded>>;
    readonly cities: readonly LordCityView[];
    readonly neighbors: readonly LordNeighborView[];
    readonly wars: readonly LordWarView[];
    readonly envoys: readonly LordEnvoyView[];
    readonly lastOrders: readonly LordPastOrder[];
    readonly world: LordWorldView;
    readonly options: readonly LordOption[];
}
