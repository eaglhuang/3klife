/**
 * SortieFormationActions — 出征編制新頁的三個按鈕，直接呼叫舊編制頁同一批控制器方法（不另寫邏輯）。
 * 槽位對應：1＝參謀官、2＝副官（0 為主將，不可改）。純 TS，不依賴 cc；大廳綁定由 a0ad 統一插入。
 */

export const SORTIE_FORMATION_SLOT = { strategist: 1, deputy: 2 } as const;

/** 只取舊控制器需要的方法，方便測試用假物件替換 */
export interface SortieFormationController {
    cycle(role: 'strategist' | 'deputy', step?: number): void;
    clear(role: 'strategist' | 'deputy'): void;
    applyBestLineup(): Promise<boolean>;
    undoBestLineup(): Promise<boolean>;
}

export interface SortieFormationActions {
    /** 點槽位：先循環下一位（step=1）；若是長按或清除動作則走 onClear */
    onPick(slot: number, step?: number): void;
    onClear(slot: number): void;
    onBest(): Promise<boolean>;
    onUndoBest(): Promise<boolean>;
}

function roleOf(slot: number): 'strategist' | 'deputy' | null {
    if (slot === SORTIE_FORMATION_SLOT.strategist) return 'strategist';
    if (slot === SORTIE_FORMATION_SLOT.deputy) return 'deputy';
    return null; // 主將與不存在的槽位不可改
}

export function sortieFormationActionsOf(ctrl: SortieFormationController): SortieFormationActions {
    return {
        onPick(slot, step = 1) {
            const role = roleOf(slot);
            if (role) ctrl.cycle(role, step);
        },
        onClear(slot) {
            const role = roleOf(slot);
            if (role) ctrl.clear(role);
        },
        onBest: () => ctrl.applyBestLineup(),
        onUndoBest: () => ctrl.undoBestLineup(),
    };
}
