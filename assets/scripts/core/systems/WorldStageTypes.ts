/**
 * WorldStageTypes — 天下大勢季度演出的共用型別（純型別，不依賴 cc）。
 *
 * 事件本體沿用季事件總線的 WorldEvent（RivalWorldEvents.ts），這裡只放
 * 諸侯個性、事件目錄、調校數值、存檔切片與季報的型別。勢力 id 一律用 NATION id（wei、shu、wu…）。
 *
 * Unity 對照：像一組 ScriptableObject 的資料欄位定義。
 */
import type { WorldEvent, WorldEventEffect, WorldEventKind, WorldEventPlayerChoice } from './RivalWorldEvents';

/** 季度演出會抽到的行為種類（總線 kind 的子集；alliance／truce／攻守勝負由既有結算產生） */
export const WORLD_ACTION_KINDS = [
    'trade', 'gift', 'diplomacy', 'summit', 'war', 'scheme', 'intel', 'assassination',
    'marriage', 'beauty_show', 'disaster', 'unrest', 'barbarian', 'domestic',
] as const satisfies readonly WorldEventKind[];
export type WorldActionKind = typeof WORLD_ACTION_KINDS[number];

/** 季度演出事件＝總線事件（選填欄位在演出事件上必填的部分見 WorldStageEvent） */
export type WorldStageEvent = WorldEvent & {
    readonly id: string;
    readonly headlineKey: string;
    readonly effects: readonly WorldEventEffect[];
    readonly involvesPlayer: boolean;
};

/** 季度報告：D 演出與 E 彈窗監聽 EVENT_WORLD_SEASON_REPORT 取得 */
export interface SeasonWorldReport {
    readonly season: number;
    readonly events: readonly WorldStageEvent[];
}

/** GameSession 發出季度報告的事件名 */
export const EVENT_WORLD_SEASON_REPORT = 'game-session-world-season-report';

export const LORD_AXES = ['aggression', 'ambition', 'greed', 'honor', 'cunning', 'charm', 'caution'] as const;
export type LordAxis = typeof LORD_AXES[number];

/** 諸侯個性（B）：七軸 0～100，加上偏好與對玩家初始態度 */
export interface LordPersonality {
    readonly nationId: string;
    readonly rulerName?: string;
    readonly axes: Readonly<Record<LordAxis, number>>;
    readonly favoriteActions: readonly WorldActionKind[];
    readonly dislikedActions: readonly WorldActionKind[];
    readonly attitudeToPlayer?: number | string;
    readonly catchphraseKey?: string;
}

/** 事件目錄的效果：role 為 actor（發動方）、target（對象諸侯）、player（主公）；抽中時換成實際勢力 id */
export interface CatalogEffect {
    readonly role: string;
    readonly stat: string;
    readonly delta: number;
}

export interface CatalogChoice {
    readonly id: string;
    readonly labelKey: string;
    readonly effects: readonly CatalogEffect[];
}

export type CatalogStrength = 'any' | 'stronger' | 'weaker';

/** 事件目錄（C）一筆 */
export interface WorldEventCatalogEntry {
    readonly id: string;
    readonly kind: WorldActionKind;
    readonly headlineKey: string;
    readonly baseWeight: number;
    /** 個性軸係數：weight = baseWeight × max(下限, 1 + Σ coef × (軸值-50)/50) */
    readonly personalityCoef: Readonly<Partial<Record<LordAxis, number>>>;
    readonly trigger: {
        /** 'spring'｜'summer'｜'autumn'｜'winter'；空＝不限 */
        readonly seasons: readonly string[];
        /** stronger＝發動方兵力高於對象；weaker＝低於對象 */
        readonly strength: CatalogStrength;
        /** 發動方對玩家的邦交範圍（只在對象是玩家時檢查） */
        readonly relation: readonly [number, number];
        readonly needsTarget: boolean;
    };
    /** true＝對象固定是玩家，會彈互動 */
    readonly involvesPlayer: boolean;
    /** 宣戰條目：只由宣戰規則抽出，一般抽事件時不會出現 */
    readonly declaration: boolean;
    /** 騷擾類：首年也允許以玩家為對象（其他以玩家為對象的 war 首年不出現） */
    readonly harassment: boolean;
    /** 外族事件的部族 id（NANMAN／WUHUAN／XIANBEI／QIANG），決定由哪些勢力承受 */
    readonly tribeId?: string;
    readonly effects: readonly CatalogEffect[];
    readonly playerChoices: readonly CatalogChoice[];
}

export interface WorldStageTuning {
    readonly minEventsPerSeason: number;
    readonly maxEventsPerSeason: number;
    readonly favoriteMultiplier: number;
    readonly dislikedMultiplier: number;
    readonly minWeightFactor: number;
    readonly defaultCooldownSeasons: number;
    /** 前幾季（含）保證某些種類至少出現一次 */
    readonly guarantees: readonly { readonly kind: WorldActionKind; readonly bySeason: number; readonly actorId?: string }[];
    /** 目錄 stat → 遊戲內 stat 名稱（money→gold、grain→food、prestige→fame…） */
    readonly statMap: Readonly<Record<string, string>>;
    /** 外族部族 → 承受的 NATION id 清單 */
    readonly tribeNations: Readonly<Record<string, readonly string[]>>;
    /** 預設個性軸值（缺資料的勢力） */
    readonly defaultAxisValue: number;
    /** 刺殺成功後，目標勢力有非主要武將陣亡的機率 */
    readonly assassinationDeathChance: number;
    /** 宣戰規則（以玩家為目標的 war 宣戰事件） */
    readonly warDeclaration: WarDeclarationTuning;
}

export interface WarDeclarationTuning {
    /** 從第幾季（含）開始可宣戰；season 0＝第一年春，4＝第二年春 */
    readonly startSeason: number;
    /** 宣戰後冷卻季數：宣戰季之後，超過此季數才會再宣戰 */
    readonly cooldownSeasons: number;
    /** 每季每位諸侯的基礎宣戰機率 */
    readonly baseChance: number;
    /** 好戰（aggression）、野心（ambition）對機率的加成係數（軸值 50 為中性） */
    readonly aggressionWeight: number;
    readonly ambitionWeight: number;
    /** 對玩家的敵意（邦交越低越高）對機率的加成係數 */
    readonly hostilityWeight: number;
    /** 機率上限 */
    readonly maxChance: number;
}

/** 諸侯名冊（天下層）：lord 與 main 永不陣亡；minor 可在刺殺成功時陣亡 */
export interface NationGenerals {
    readonly lord: string;
    readonly main: readonly string[];
    readonly minor: readonly string[];
}

/** 存檔切片（選填欄位 worldStage）：冷卻、保證種類與陣亡紀錄用 */
export interface WorldStageSave {
    readonly lastSeason: number;
    /** 種類 → 最近出現的季（宣戰冷卻用的鍵見 WAR_DECLARATION_KEY） */
    readonly kindLast: Readonly<Record<string, number>>;
    /** 目錄 id → 最近出現的季 */
    readonly entryLast: Readonly<Record<string, number>>;
    /** 勢力 id → 已陣亡的非主要武將名（只存天下層，不碰我方名冊） */
    readonly deadGenerals: Readonly<Record<string, readonly string[]>>;
}

/** kindLast 裡記錄「最近一次宣戰」的鍵（與種類同表，但不是事件種類） */
export const WAR_DECLARATION_KEY = 'war_declaration';

export const EMPTY_WORLD_STAGE_SAVE: WorldStageSave = Object.freeze({ lastSeason: -1, kindLast: {}, entryLast: {}, deadGenerals: {} });

export type { WorldEventEffect, WorldEventPlayerChoice };
