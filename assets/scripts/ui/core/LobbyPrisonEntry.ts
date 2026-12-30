// @spec-source → 俘虜處理系統／監獄；PROG-2-12385 監獄入口放進大廳選單（內政）
/**
 * LobbyPrisonEntry — 大廳選單「監獄」項目的顯示規則（純邏輯，不依賴 cc）。
 *   - 抓到第一位俘虜後才出現（待處置、關押、已放走、或存檔旗標 everCaptured 任一成立）
 *   - 有人待處置，或關押中的俘虜有原勢力來贖，就亮紅點
 *   - 空監獄點進去，畫面上顯示一句白話說明怎麼抓到俘虜（PrisonCellController 的 emptyHow）
 */
import type { PrisonState } from '../../core/systems/PrisonerOfWar';

export interface PrisonEntryInput {
    prison: Pick<PrisonState, 'pending' | 'prisoners' | 'released'> & { everCaptured?: boolean };
    /** 該俘虜目前有沒有人來贖（GameSession.ransomOfferOf !== null） */
    hasRansomOffer: (targetUid: string) => boolean;
}

export interface PrisonMenuView {
    visible: boolean;
    dot: boolean;
}

export function prisonMenuView(input: PrisonEntryInput): PrisonMenuView {
    const p = input.prison;
    const visible = p.everCaptured === true || p.pending.length > 0 || p.prisoners.length > 0 || p.released.length > 0;
    const dot = visible && (p.pending.length > 0 || p.prisoners.some((x) => input.hasRansomOffer(x.targetUid)));
    return { visible, dot };
}
