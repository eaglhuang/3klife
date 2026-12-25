/**
 * 名牌顯示規則（PROG-2-10436，使用者 11/30 裁決）：
 * 血量未滿，或此單位目前是玩家瞄準中的可選目標，才顯示名牌；滿血且未瞄準則隱藏。
 * 純邏輯，不依賴 cc。
 */
export function nameplateShown(hp: number, maxHp: number, focused: boolean, keepForDebuff = false): boolean {
    if (focused) return true;
    if (keepForDebuff) return true;
    return hp < maxHp;
}

/**
 * 減少動態下的減益保底（PROG-2-11289）：滿血單位若有減益，名牌（含頭頂狀態圖示列）仍要顯示，
 * 否則減益只剩循環特效被關掉，玩家就完全看不到。未開減少動態時一律 false，行為與原規則相同。
 */
export function keepNameplateForReducedDebuff(reduceMotion: boolean, hasDebuffIcon: boolean): boolean {
    return reduceMotion && hasDebuffIcon;
}

/** 這幾種狀態會直接改變玩家的下一步：滿血也要亮名牌，否則頭頂圖示跟著名牌一起藏掉 */
const ALWAYS_SHOWN_KINDS: ReadonlySet<string> = new Set(['stun', 'rooted', 'controlled', 'marked']);

export function keepNameplateForKeyStatus(kinds: readonly string[] | null): boolean {
    if (kinds) for (let i = 0; i < kinds.length; i++) if (ALWAYS_SHOWN_KINDS.has(kinds[i])) return true;
    return false;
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
