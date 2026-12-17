/**
 * SortieFormationActions — 出征編制新頁的三個按鈕，直接呼叫舊編制頁同一批控制器方法（不另寫邏輯）。
 * 槽位對應：1＝參謀官、2＝副官（0 為主將，不可改）。純 TS，不依賴 cc；大廳綁定由 a0ad 統一插入。
 */

export const SORTIE_FORMATION_SLOT = { strategist: 1, deputy: 2 } as const;

/** 只取舊控制器需要的方法，方便測試用假物件替換 */
export interface SortieFormationController {
    options(role: 'strategist' | 'deputy'): ReadonlyArray<{ id: string; name?: string } | null>;
    nameOf(id: string): string;
    choose(role: 'strategist' | 'deputy', uid: string | null): void;
    cycle(role: 'strategist' | 'deputy', step?: number): void;
    clear(role: 'strategist' | 'deputy'): void;
    applyBestLineup(): Promise<boolean>;
    undoBestLineup(): Promise<boolean>;
}

export interface SortieCandidate { id: string | null; name: string }

export interface SortieFormationActions {
    /** 候選清單（第一格是「不派」）；主將槽或不存在的槽位回傳空陣列 */
    candidatesOf(slot: number): SortieCandidate[];
    /** 點候選清單直接選定（id 為 null 即不派） */
    onChoose(slot: number, id: string | null): void;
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
        candidatesOf(slot) {
            const role = roleOf(slot);
            if (!role) return [];
            return ctrl.options(role).map((g) => (g ? { id: g.id, name: g.name ?? ctrl.nameOf(g.id) } : { id: null, name: '' }));
        },
        onChoose(slot, id) {
            const role = roleOf(slot);
            if (role) ctrl.choose(role, id);
        },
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
