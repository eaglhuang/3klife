/**
 * TallyPickFilter — 武將詳情「挑選虎符」清單的篩選（只看可裝上）。
 * 純資料函式，不依賴 cc；只決定籤上的文字與篩完的清單，不改存檔、不改裝卸規則。
 * 開關 TALLY_PICK_FILTER_ENABLED 關閉時，TallySlotPanel 走原本的路徑，畫面與舊版相同。
 */
import type { TallySlotCandidate } from '../../core/systems/TallySlotController';
import type { UiText } from '../kit/UiKitTypes';
import type { TallyFilterGroup } from '../kit/UiTallyTypes';

/** 功能開關：預設關閉。開啟前需先通過 UiSelfDrawGuard 與相關測試。 */
export const TALLY_PICK_FILTER_ENABLED = false;

export const TALLY_PICK_FILTER_GROUP = 'pick';

export type TallyPickFilter = 'all' | 'free';

const text = (key: string, zhTW: string): UiText => ({ key: `ui.tally.slot.${key}`, zhTW });

export const TALLY_PICK_FILTER_UI = {
    all: text('pick_filter_all', '全部'),
    free: text('pick_filter_free', '可裝上'),
    freeNone: text('pick_free_none', '目前沒有可裝上的虎符'),
    freeHow: text('pick_free_how', '虎符都裝在其他武將身上'),
} as const;

/** 籤的代號與篩選值相同；不認識的代號回傳 null */
export function parseTallyPickFilter(id: string): TallyPickFilter | null {
    return id === 'all' || id === 'free' ? id : null;
}

/** 只留可以直接裝上的（不在別人身上）；all 原樣回傳新陣列 */
export function applyTallyPickFilter(candidates: readonly TallySlotCandidate[], filter: TallyPickFilter): TallySlotCandidate[] {
    return filter === 'free' ? candidates.filter((c) => c.holderName === null) : [...candidates];
}

/** 篩選籤的群組；數字是各籤篩前的張數 */
export function tallyPickFilterGroups(selected: TallyPickFilter, candidates: readonly TallySlotCandidate[]): TallyFilterGroup[] {
    const free = candidates.filter((c) => c.holderName === null).length;
    return [{
        id: TALLY_PICK_FILTER_GROUP,
        selected,
        options: [
            { id: 'all', text: TALLY_PICK_FILTER_UI.all, count: candidates.length },
            { id: 'free', text: TALLY_PICK_FILTER_UI.free, count: free },
        ],
    }];
}
