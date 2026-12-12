// @spec-source → 學府缺口稽核 2（academy-depth-audit2-1212）第 1 項「支援卡羈絆等級＋羈絆事件鏈」，PM 已核准
/**
 * AcademySupportBondChain — 支援卡羈絆等級與連續事件鏈（純函式，資料驅動，不依賴 cc，不接畫面）
 *
 * 資料：assets/resources/data/academy-support-bond-chains.json
 * - levelThresholds：羈絆點數 → 等級 1～3。
 * - chains：每張卡一條鏈，第 n 段需要等級 n，且前一段已看過（連續事件，不跳段）。
 * - enabled 預設 false：關閉時一律回傳空結果，呼叫端不用另外判斷。
 *
 * 不修改傳入物件。接線（累積羈絆點數、何時彈事件、存檔欄位）不在本模組，交給流程接線者。
 * Unity 對照：像一份 ScriptableObject 事件表加一個只回傳「該播哪一段」的查詢函式。
 */
import chainJson from '../../../../resources/data/academy-support-bond-chains.json';
import type { AcademyStatKey } from './AcademyTypes';

export interface BondChainStep {
    readonly eventId: string;
    readonly level: number;
    readonly titleKey: string;
    readonly bodyKey: string;
    readonly statGain: Partial<Record<AcademyStatKey, number>>;
    readonly bondGain: number;
}

export interface BondChain {
    readonly cardId: string;
    readonly steps: readonly BondChainStep[];
}

export interface AcademySupportBondConfig {
    readonly enabled: boolean;
    readonly levelThresholds: readonly number[];
    readonly chains: readonly BondChain[];
}

export const ACADEMY_SUPPORT_BOND_CONFIG = chainJson as unknown as AcademySupportBondConfig;

/** 羈絆點數換等級：0 級（未達第一道門檻）到最高級。負數或非有限數視為 0 點。 */
export function bondLevelOf(points: number, config: AcademySupportBondConfig = ACADEMY_SUPPORT_BOND_CONFIG): number {
    const p = Number.isFinite(points) ? points : 0;
    let level = 0;
    for (const t of config.levelThresholds) {
        if (p >= t) level += 1;
    }
    return level;
}

/**
 * 回傳該卡現在可以播的下一段事件；沒有就回傳 null。
 * 條件：旗標開啟、該卡有鏈、前一段都已看過（firedEventIds）、羈絆等級夠。已看過的段不會重播。
 */
export function nextBondEvent(
    cardId: string,
    bondPoints: number,
    firedEventIds: readonly string[],
    config: AcademySupportBondConfig = ACADEMY_SUPPORT_BOND_CONFIG,
): BondChainStep | null {
    if (!config.enabled) return null;
    const chain = config.chains.find(c => c.cardId === cardId);
    if (!chain) return null;
    const level = bondLevelOf(bondPoints, config);
    for (const step of chain.steps) {
        if (firedEventIds.indexOf(step.eventId) >= 0) continue;
        return step.level <= level ? step : null;
    }
    return null;
}

/**
 * 一次列出一批支援卡各自「現在可以播的下一段」，依輸入卡序，沒有可播的卡不列。
 * bondByCard：卡 id → 羈絆點數。
 */
export function listDueBondEvents(
    cardIds: readonly string[],
    bondByCard: Readonly<Record<string, number>>,
    firedEventIds: readonly string[],
    config: AcademySupportBondConfig = ACADEMY_SUPPORT_BOND_CONFIG,
): Array<{ cardId: string; step: BondChainStep }> {
    const out: Array<{ cardId: string; step: BondChainStep }> = [];
    for (const cardId of cardIds) {
        const step = nextBondEvent(cardId, bondByCard[cardId] ?? 0, firedEventIds, config);
        if (step) out.push({ cardId, step });
    }
    return out;
}
