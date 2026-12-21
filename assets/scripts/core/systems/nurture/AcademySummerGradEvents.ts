/**
 * AcademySummerGradEvents — 學府夏訓（夏季）與結業事件接線（純邏輯，不依賴 cc；PROG-2-12607）
 *
 * - 資料：assets/resources/data/academy-summer-grad-events.json（夏訓 5 則 season=1、結業 5 則）。
 * - 開關：ACADEMY_SUMMER_GRAD_CONFIG.enabled 預設 false。四語（en/ja/zh-CN）鍵到齊前不併池，
 *   到齊後改 true 才算完成（翻譯管理員處理，見 i18n-requests/PROG-2-12607.json）。
 * - 夏訓：只在夏季（seasonIndex === 1）併進季事件池；結業：結業回合打斷點前先抽一則。
 */
import dataJson from '../../../../resources/data/academy-summer-grad-events.json';
import type { AcademyStatKey } from './AcademyTypes';

export interface SummerGradOption {
    readonly id: string;
    readonly labelKey: string;
    readonly statDelta: Partial<Record<AcademyStatKey, number>>;
    readonly moodDelta: number;
}

export interface SummerGradEventDef {
    readonly id: string;
    /** 夏訓事件才有；1＝夏季 */
    readonly season?: number;
    readonly titleKey: string;
    readonly lineKey: string;
    readonly options: readonly SummerGradOption[];
}

/** 可改的開關（測試與日後上線用）；預設關閉 */
export const ACADEMY_SUMMER_GRAD_CONFIG: { enabled: boolean } = { enabled: false };

const DATA = dataJson as unknown as { summer: SummerGradEventDef[]; graduation: SummerGradEventDef[] };

export const ACADEMY_SUMMER_EVENTS: readonly SummerGradEventDef[] = DATA.summer;
export const ACADEMY_GRADUATION_EVENTS: readonly SummerGradEventDef[] = DATA.graduation;

/** 某季可併池的夏訓事件（季節過濾）；未啟用或非該季回傳空陣列 */
export function summerEventsForSeason(seasonIndex: number): readonly SummerGradEventDef[] {
    if (!ACADEMY_SUMMER_GRAD_CONFIG.enabled) return [];
    return ACADEMY_SUMMER_EVENTS.filter((e) => e.season === seasonIndex);
}

/** 用 id 查夏訓或結業事件（不看開關，供結算與畫面查表） */
export function findSummerGradEvent(id: string | null | undefined): SummerGradEventDef | null {
    if (!id) return null;
    return ACADEMY_SUMMER_EVENTS.find((e) => e.id === id) ?? ACADEMY_GRADUATION_EVENTS.find((e) => e.id === id) ?? null;
}

export function isGraduationEventId(id: string | null | undefined): boolean {
    return !!id && ACADEMY_GRADUATION_EVENTS.some((e) => e.id === id);
}
