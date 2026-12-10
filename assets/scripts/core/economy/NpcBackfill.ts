/**
 * NpcBackfill — 城池特產 NPC 補位數量（12/03 口述 §七-4，純函式）
 *
 * 公式：npcBackfillCount = max(0, min(maxNpcListings, idealActiveHeroCount - activeHeroCountInCity))
 *   - 在城活躍武將 >= idealActiveHeroCount（預設 5）時補位歸 0。
 *   - 單城 NPC 掛單上限 maxNpcListings（預設 3）。
 *
 * 約束：
 *   - 不依賴 cc，不讀檔、不寫存檔；數值全部來自 npc-backfill.provisional.json（provisional）。
 *   - 只回傳「要補幾筆」，不產生掛單內容、不接畫面（掛單接線另案）。
 *   - 活躍人數 NaN 視為 0 人（最大補位）；負數視為 0 人；極大值（含 Infinity）視同達門檻。
 */

/** 補位設定（對應 npc-backfill.provisional.json） */
export interface NpcBackfillConfig {
    readonly schema: 'npc-backfill.v1';
    readonly provisional: boolean;
    /** 在城活躍武將達此人數時補位歸 0 */
    readonly idealActiveHeroCount: number;
    /** 單城 NPC 掛單上限（筆） */
    readonly maxNpcListings: number;
}

/** 驗證設定；缺欄位或型別錯誤直接丟錯，不靜默補值。 */
export function parseNpcBackfillConfig(raw: unknown): NpcBackfillConfig {
    const r = raw as Record<string, unknown> | null;
    if (!r || typeof r !== 'object') throw new Error('npc-backfill: 設定必須為物件');
    if (r.schema !== 'npc-backfill.v1') throw new Error('npc-backfill: schema 不符');
    const int = (v: unknown, path: string): number => {
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
            throw new Error(`npc-backfill: ${path} 必須為非負整數`);
        }
        return v;
    };
    return {
        schema: 'npc-backfill.v1',
        provisional: r.provisional === true,
        idealActiveHeroCount: int(r.idealActiveHeroCount, 'idealActiveHeroCount'),
        maxNpcListings: int(r.maxNpcListings, 'maxNpcListings'),
    };
}

/** 依在城活躍武將人數計算本城要由 NPC 補上的掛單筆數（整數，0 ~ maxNpcListings）。 */
export function computeNpcBackfillCount(activeHeroCountInCity: number, config: NpcBackfillConfig): number {
    // NaN 視為 0 人（最大補位）；+Infinity 夾到門檻（補位 0）；負數視為 0 人。
    const raw = Number.isNaN(activeHeroCountInCity) ? 0 : activeHeroCountInCity;
    const active = Math.max(0, Math.min(config.idealActiveHeroCount, Math.floor(raw)));
    const shortage = config.idealActiveHeroCount - active;
    return Math.max(0, Math.min(config.maxNpcListings, shortage));
}
