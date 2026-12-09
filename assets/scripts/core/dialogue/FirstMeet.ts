// @spec-source → 武將台詞系統（PROG-2-9964）；初見台詞（PROG-2-11305）
/**
 * FirstMeet — 武將與主角初次見面的純邏輯（不依賴 cc）。
 * - pickFirstMeetGeneral：眼前的武將中挑第一位尚未初見的；全部見過回 null。
 * - markFirstMet：把武將加進已初見名單（回傳新陣列，不改原陣列）；已在名單內則 added 為 false。
 * 存檔欄位與正規化在 PlayerSaveService（firstMeetGeneralIds），舊檔沒有該欄位視為空集合。
 */

/** 在場武將中挑第一位尚未初見的（依出現順序）；全部見過或無人在場回 null。 */
export function pickFirstMeetGeneral(metIds: readonly string[], presentIds: readonly string[]): string | null {
    const met = new Set(metIds);
    for (const id of presentIds) {
        if (id && !met.has(id)) return id;
    }
    return null;
}

/** 把武將記為已初見；重複呼叫不會重複加入。 */
export function markFirstMet(metIds: readonly string[], generalId: string): { ids: string[]; added: boolean } {
    if (!generalId || metIds.includes(generalId)) return { ids: [...metIds], added: false };
    return { ids: [...metIds, generalId], added: true };
}
