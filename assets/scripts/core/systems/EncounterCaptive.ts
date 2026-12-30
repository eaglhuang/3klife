// @spec-source → 俘虜處理系統（POW_Record）；PROG-2-12381 虎牢關俘虜改指定名單
/**
 * EncounterCaptive — 本關俘虜名單（純邏輯，不依賴 cc）
 *
 * 關卡資料 captiveGeneralIds 有填：打贏後依序遞補，敵方主將不被俘（落敗撤走）。
 * 沒填：維持原規則，俘虜敵方主將。
 * 「玩家已擁有／已在待處置／已在監獄」的判斷由 GameSession.capturePrisoner 負責（回傳 null 就換下一位）。
 */
export interface CaptiveEncounterShape {
    enemyGeneralId?: string;
    captiveGeneralIds?: readonly string[];
}

/** 這關打贏後可抓的武將 id，依優先順序；空陣列代表這關不出俘虜 */
export function captiveCandidateIds(encounter: CaptiveEncounterShape | null | undefined, fallbackEnemyId: string | null): string[] {
    const listed = encounter?.captiveGeneralIds;
    if (Array.isArray(listed) && listed.length > 0) {
        return Array.from(new Set(listed.filter((id): id is string => typeof id === 'string' && id.length > 0)));
    }
    const enemyId = encounter?.enemyGeneralId ?? fallbackEnemyId;
    return enemyId ? [enemyId] : [];
}

/** 依序嘗試每位候選，第一個抓成功就停；回傳抓到的結果與 id */
export async function captureFirstAvailable<T>(
    ids: readonly string[],
    tryCapture: (id: string) => Promise<T | null>,
): Promise<{ id: string; result: T } | null> {
    for (const id of ids) {
        const result = await tryCapture(id);
        if (result) return { id, result };
    }
    return null;
}
