// @spec-source → 新手引導「每 3 回合給一句阿米小結」（academy-newbie20-1212 新 9）；PROG-2-11864
/**
 * AcademyAmiRecap — 阿米每 3 回合一句小結（純邏輯，不依賴 cc）。
 * 只在期中之前出現；內容是「目前最高的屬性」與「離期中還有幾回合」，不改任何數值。
 */
import { ACADEMY_GROWTH_RULES } from './AcademyGrowthRules';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from './AcademyTypes';

export const AMI_RECAP_EVERY_TURNS = 3;

export interface AmiRecap {
    /** 目前最高的屬性（同分取順序在前） */
    topStat: AcademyStatKey;
    /** 離期中考還有幾回合（含當回合到期中回合的差） */
    turnsToMidterm: number;
}

/**
 * 剛走完 finishedTurn 這一回合時，要不要說小結。
 * 條件：回合數是 3 的倍數，且期中還沒到（finishedTurn 小於期中回合）。
 */
export function amiRecapOf(finishedTurn: number, stats: Readonly<Record<AcademyStatKey, number>>): AmiRecap | null {
    const midterm = ACADEMY_GROWTH_RULES.midtermGoal.turn;
    if (finishedTurn < 1 || finishedTurn % AMI_RECAP_EVERY_TURNS !== 0 || finishedTurn >= midterm) return null;
    let top = ACADEMY_STAT_KEYS[0];
    for (const key of ACADEMY_STAT_KEYS) if ((stats[key] ?? 0) > (stats[top] ?? 0)) top = key;
    return { topStat: top, turnsToMidterm: midterm - finishedTurn };
}

/** 阿米登場查詢的唯一接點：共用查詢接上前沒有來源 */
let amiArrivalQuery: (() => boolean) | null = null;
export function setAmiArrivalQuery(query: (() => boolean) | null): void { amiArrivalQuery = query; }

/** 阿米登場了沒；沒接、查詢丟錯或回的不是 true 一律當沒登場（提示都不出） */
export function hasAmiArrived(): boolean {
    try { return amiArrivalQuery?.() === true; } catch { return false; }
}
