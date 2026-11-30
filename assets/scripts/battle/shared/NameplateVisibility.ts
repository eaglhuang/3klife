/**
 * 名牌顯示規則（PROG-2-10436，使用者 11/30 裁決）：
 * 血量未滿，或此單位目前是玩家瞄準中的可選目標，才顯示名牌；滿血且未瞄準則隱藏。
 * 純邏輯，不依賴 cc。
 */
export function nameplateShown(hp: number, maxHp: number, focused: boolean): boolean {
    if (focused) return true;
    return hp < maxHp;
}

/** 瞄準模式下可選的陣營 ID（單位 id；主將以 general:<faction> 表示）。 */
export function plateFocusIdsForTargeting<F>(
    units: Iterable<{ id: string; faction: F; isDead(): boolean }>,
    wantFaction: F,
    generalKeys: readonly string[] = [],
): string[] {
    const ids: string[] = [];
    for (const u of units) {
        if (u.faction === wantFaction && !u.isDead()) ids.push(u.id);
    }
    return ids.concat(generalKeys);
}
