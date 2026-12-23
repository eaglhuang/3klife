/**
 * UltFreezeGate — 奧義前搖「凍結其他單位」的決策（純邏輯，不依賴 cc）。
 *
 * 使用者裁決（12/18）：凍結其他單位只在奧義採用；普通大招只做前搖橫移，不凍結。
 * 這裡只回答「這次施放要不要凍結、凍結哪些單位」，不決定畫面怎麼演。
 * 不改戰鬥規則：不判斷傷害、不改行動順序，只給演出層一個名單。
 *
 * 開關預設關（ULT_FREEZE_SWITCH.enabled）；關閉時永遠回空名單，行為與現況相同。
 */

export const ULT_FREEZE_SWITCH = { enabled: false };

/** 施放種類：只有奧義會凍結，普通大招與一般攻擊不會。 */
export type CastKind = 'normal' | 'ultimate';

/** 是否凍結其他單位（僅奧義且開關開啟）。 */
export function shouldFreezeOthers(kind: CastKind, enabled: boolean = ULT_FREEZE_SWITCH.enabled): boolean {
    return enabled && kind === 'ultimate';
}

/**
 * 取得要凍結的單位 ID 名單：施放者以外的所有單位。
 * 不應凍結時回空陣列；ID 順序保持輸入順序，且不重複。
 */
export function frozenUnitIds(
    allUnitIds: readonly string[],
    casterId: string,
    kind: CastKind,
    enabled: boolean = ULT_FREEZE_SWITCH.enabled,
): string[] {
    if (!shouldFreezeOthers(kind, enabled)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of allUnitIds) {
        if (id === casterId || seen.has(id)) continue;
        seen.add(id);
        out.push(id);
    }
    return out;
}
