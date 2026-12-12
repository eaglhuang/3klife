/**
 * LobbyEntryController — 大廳角落兩個入口的純邏輯（不依賴 cc）
 *
 * - 榮譽牆入口：歷年榮譽牆（PROG-2-10284）原本沒有呼叫端，玩家進不去。
 *   第一年尚無榮譽紀錄時，入口旁顯示一句白話預告。
 * - 網路狀態指示器（PROG-2-1881）：單機模式不顯示，只有設定了同步伺服器（線上模式）才顯示同步狀態。
 *
 * 畫面節點的建立與點擊綁定見 ui/components/LobbyEntryButtons.ts；LobbyScene 只負責呼叫。
 */
import type { HonorWallSaveSlice } from '../../core/systems/HonorWallModel';

export const HONOR_WALL_ENTRY_LABEL = '榮譽牆';
/** 第一年還沒有榮譽時的白話預告 */
export const HONOR_WALL_ENTRY_PREVIEW_HINT = '年底典禮會在這裡掛上你的名字';

export interface HonorWallEntryView {
    readonly label: string;
    /** null = 已有榮譽紀錄，不顯示預告 */
    readonly hint: string | null;
}

export function honorWallEntryView(slice: Pick<HonorWallSaveSlice, 'honorWallRecords'>): HonorWallEntryView {
    const hasRecords = slice.honorWallRecords.length > 0;
    return {
        label: HONOR_WALL_ENTRY_LABEL,
        hint: hasRecords ? null : HONOR_WALL_ENTRY_PREVIEW_HINT,
    };
}

/** 單機模式（未設定同步伺服器）不顯示網路／同步狀態；線上模式才顯示 */
export function shouldShowNetworkStatus(syncServerConfigured: boolean): boolean {
    return syncServerConfigured === true;
}
