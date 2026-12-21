/**
 * AcademyCalendar — 學府修業「第幾季／本季第幾週」的唯一換算（純函式，不依賴 cc）。
 *
 * 規則（使用者裁定，36 回合＝9 季×4 週）：
 * - 每季 4 回合（4 週），每 4 回合一季；第 1～4 回合＝第 1 季第 1～4 週，第 5 回合＝第 2 季第 1 週。
 * - 季序與週次都只從這裡算；修業頁標題、四週格、其他顯示點都呼叫 academyCalendarOf，不各自換算。
 * - 季事件（AcademyGrowthRules.seasonEvent.turnsPerSeason）仍是引擎內部的抽選節奏，不由本檔決定。
 */
import { ACADEMY_TOTAL_TURNS } from './AcademyTypes';

/** 一季幾週（＝幾回合） */
export const ACADEMY_WEEKS_PER_SEASON = 4;

/** 全學府的季數（36 回合 ÷ 每季週數） */
export const ACADEMY_SEASONS_TOTAL = ACADEMY_TOTAL_TURNS / ACADEMY_WEEKS_PER_SEASON;

export interface AcademyCalendarPos {
    /** 第幾季（從 1 起，最大 ACADEMY_SEASONS_TOTAL） */
    seasonNo: number;
    /** 本季第幾週（1～ACADEMY_WEEKS_PER_SEASON） */
    currentWeek: number;
}

/**
 * 回合（1 起算）→ 季與週。非有限數視為第 1 回合；小於 1 夾到 1，大於總回合夾到最後一回合。
 */
export function academyCalendarOf(turn: number): AcademyCalendarPos {
    const raw = Number.isFinite(turn) ? Math.floor(turn) : 1;
    const t = Math.min(ACADEMY_TOTAL_TURNS, Math.max(1, raw));
    const idx = t - 1;
    return {
        seasonNo: Math.floor(idx / ACADEMY_WEEKS_PER_SEASON) + 1,
        currentWeek: (idx % ACADEMY_WEEKS_PER_SEASON) + 1,
    };
}
