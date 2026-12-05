// @spec-source → 學府培育畢業評級模型與三份成績單定型規格書.md；PROG-2-10772（12/04 PM 數值裁定）
/**
 * ProwessScale — 實力層新刻度（純邏輯，不依賴 cc）。
 *
 * 12/04 PM 數值裁定（PROG-2-10772）：
 * - (a) 資質取 base（出生資質），不取 current。
 * - (c) 先把「增益」夾在 0..單項上限（500），再算實力 = 夾在 [資質×17, 資質×20] 之內的 資質×17＋增益。
 * - 保底＝資質×17、上限＝資質×20；戰場值＝實力÷17（戰場端由戰場專家改）。
 *
 * 舊存檔（實力層仍是舊刻度）由 PlayerSaveMigrations 的 1.1.0→1.2.0 步驟一次性遷移：
 * - (b) 舊實力已在新刻度（≥ 資質×17）者只做上限夾限；否則把舊值當增益，套用上式。
 * - 每筆武將記 prowessScaleVersion，重跑不會再變。
 *
 * Unity 對照：像一條 Clamp(Min, Max) 曲線，數值表改了以後舊存檔用一次版本號升級。
 */

/** 保底：實力不低於資質×17 */
export const PROWESS_FLOOR_PER_TALENT = 17;
/** 上限：實力不超過資質×20 */
export const PROWESS_CEIL_PER_TALENT = 20;
/** 單項增益上限（與學府五維單項上限 ACADEMY_STAT_CAP 同值） */
export const PROWESS_GAIN_CAP = 500;
/** 實力層刻度版本：2 = 新刻度（資質×17 保底、資質×20 上限） */
export const PROWESS_SCALE_VERSION = 2;

/**
 * 新刻度實力：clamp(資質×17＋clamp(增益, 0, gainCap), 資質×17, 資質×20)。
 * gainCap 預設 500（學府增益）；培育路徑傳 Infinity（培育增益本來就受 資質×20 限制）。
 */
export function prowessOnNewScale(talent: number, gain: number, gainCap: number = PROWESS_GAIN_CAP): number {
    const floor = talent * PROWESS_FLOOR_PER_TALENT;
    const ceil = talent * PROWESS_CEIL_PER_TALENT;
    const cappedGain = Math.min(Math.max(0, gain), gainCap);
    return Math.min(ceil, Math.max(floor, floor + cappedGain));
}

/**
 * 一次性遷移：舊實力值 → 新刻度。
 * - 舊值 ≥ 資質×17（已在新刻度）→ 只做上限夾限 min(舊值, 資質×20)。
 * - 否則舊值當學府增益 → prowessOnNewScale(資質, 舊值)。
 */
export function migrateProwessValue(talent: number, oldProwess: number): number {
    const floor = talent * PROWESS_FLOOR_PER_TALENT;
    if (oldProwess >= floor) return Math.min(oldProwess, talent * PROWESS_CEIL_PER_TALENT);
    return prowessOnNewScale(talent, oldProwess, PROWESS_GAIN_CAP);
}

/** 武將資質（出生資質）：dualLayerStats[key].base；沒有就回 undefined，呼叫端保留原值 */
export function talentBaseOf(general: { dualLayerStats?: unknown }, key: string): number | undefined {
    const layers = general.dualLayerStats as Record<string, { base?: unknown } | undefined> | undefined;
    const base = layers?.[key]?.base;
    return typeof base === 'number' && Number.isFinite(base) ? base : undefined;
}

/**
 * 就地遷移一筆武將紀錄（PlayerSaveMigrations 用）。
 * 已有 prowessScaleVersion ≥ 2 的紀錄不動（冪等）。
 * 會同時遷移 dualLayerStats[key].prowess 與頂層 prowess 物件（培育路徑寫在那裡，戰場會讀）。
 */
export function migrateGeneralProwessScale(record: Record<string, unknown>): void {
    const version = typeof record.prowessScaleVersion === 'number' ? record.prowessScaleVersion : 0;
    if (version >= PROWESS_SCALE_VERSION) return;

    const owner = record as { dualLayerStats?: unknown };
    let hasProwess = false;
    const layers = record.dualLayerStats as Record<string, Record<string, unknown> | undefined> | undefined;
    if (layers && typeof layers === 'object') {
        for (const key of Object.keys(layers)) {
            const layer = layers[key];
            if (!layer || typeof layer.prowess !== 'number') continue;
            hasProwess = true;
            const talent = talentBaseOf(owner, key);
            if (talent === undefined) continue;
            layer.prowess = migrateProwessValue(talent, layer.prowess);
        }
    }

    const topProwess = record.prowess as Record<string, unknown> | undefined;
    if (topProwess && typeof topProwess === 'object' && !Array.isArray(topProwess)) {
        const next: Record<string, unknown> = { ...topProwess };
        for (const key of Object.keys(next)) {
            if (typeof next[key] !== 'number') continue;
            hasProwess = true;
            const talent = talentBaseOf(owner, key);
            if (talent === undefined) continue;
            next[key] = migrateProwessValue(talent, next[key] as number);
        }
        record.prowess = next;
    }

    // 沒有任何實力值的紀錄不需要標版本（無資料可遷，也不改動原紀錄）；有實力值才記旗標，重跑即冪等
    if (hasProwess) record.prowessScaleVersion = PROWESS_SCALE_VERSION;
}
