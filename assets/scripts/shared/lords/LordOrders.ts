// @spec-source → 諸侯決策層規格 §三
/**
 * LordOrders — 命令單：腦袋對一張局勢單的回覆（純型別與常數）。腦袋只能出主意，改數字的是執行層。
 */
import { LORD_SHEET_VERSION } from './LordSituation';

/** 大方針：休養、備戰、擴張、固守、結盟、復仇 */
export const LORD_POLICIES = ['rest', 'prepare', 'expand', 'hold', 'ally', 'revenge'] as const;
export type LordPolicy = typeof LORD_POLICIES[number];

/**
 * 開墾、修城、安民、徵兵、練兵、囤糧、招賢、派人駐守、送禮、結盟、毀約、求援、宣戰、增援、圍城、退兵、議和、派密使、密訪
 */
export const LORD_ORDER_KINDS = [
    'reclaim', 'fortify', 'pacify', 'recruit', 'drill', 'stockpile', 'seekTalent', 'garrison', 'gift', 'alliance',
    'breakAlliance', 'askAid', 'declareWar', 'reinforce', 'besiege', 'retreat', 'peace', 'secretEnvoy', 'secretVisit',
] as const;
export type LordOrderKind = typeof LORD_ORDER_KINDS[number];

/** 理由代碼：史官與傳聞拿來寫玩家看得懂的「為什麼」 */
export const LORD_REASONS = [
    'lowFood', 'lowTroops', 'lowMorale', 'recovering', 'buildUp', 'winterSupply', 'talentWanted',
    'seekFriend', 'threatened', 'allyCalls', 'underAttack', 'justCause', 'grudge', 'stronger', 'opening',
    'noFood', 'heavyLoss', 'exhausted',
] as const;
export type LordReason = typeof LORD_REASONS[number];

/** 每張命令單最多幾條 */
export const LORD_MAX_ORDERS = 3;

export interface LordOrder {
    /** 局勢單裡某個可選命令；執行層照它核對種類與目標 */
    readonly optionId: string;
    readonly kind: LordOrderKind;
    readonly officerId?: string;
    readonly targetLordId?: string;
    readonly targetCityId?: string;
    readonly warId?: string;
    readonly amount?: number;
    readonly reason: LordReason;
}

/** 本機規則、中台、裝置端模型、測試假腦；這些代號不顯示給玩家 */
export type LordBrainKind = 'local' | 'server' | 'device' | 'test';

export interface LordOrderSheet {
    readonly version: typeof LORD_SHEET_VERSION;
    readonly season: number;
    readonly lordId: string;
    readonly policy: LordPolicy;
    readonly orders: readonly LordOrder[];
    /** 寫進紀錄，之後可重播、可查 */
    readonly source: { readonly brain: LordBrainKind; readonly version: string };
    /** 出手時蓋上：局勢單雜湊與格式版本、規則版號、亂數種子 */
    readonly stamp?: { readonly situationHash: number; readonly situationVersion: number; readonly rulesVersion: number; readonly seed: number };
}

/**
 * 快取用（中台、裝置端）：命令單綁這一局的季、人、城，不能跨存檔；快取存的是「想怎麼做」，
 * 以局勢單的 bucketKey 為鍵，取出後由呼叫端對到這一局的可選命令上。
 */
export interface LordCachedPlan {
    readonly bucketKey: string;
    readonly policy: LordPolicy;
    readonly intents: readonly { readonly kind: LordOrderKind; readonly reason: LordReason }[];
}

/**
 * 蒐集玩法用的欄位（規格 §五）：只有局勢分級、選了什麼、後來結果，不含姓名、帳號、對話。
 * 現在只留型別，不蒐集、不上傳；開始蒐集前要先有設定裡的說明與關閉選項。
 */
export interface LordPlayRecord {
    readonly bucketKey: string;
    readonly policy: LordPolicy;
    readonly kinds: readonly LordOrderKind[];
    readonly outcomes: readonly ('done' | 'failed' | 'rejected')[];
}
