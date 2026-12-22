/**
 * StreetPersonaVenue.ts — 街頭武將依史實個性偏好挑場所（純邏輯，不依賴 cc）
 *
 * 職責：給定武將 id 與候選場景，依偏好表加權抽一個場景；只有通過機率閘（chance）才採用偏好。
 * 不負責：作息表（scheduledVenue）、低需求（pickNeedVenue）、精力偏向（pickRestBias）、偏好表內容（life-persona-venue.json）。
 * 呼叫端把本函式插在「低需求」之後、「隨機」之前；回傳 undefined 時照原流程走。
 */

/** 偏好表設定：generals 以武將 id 查；查無則用 default（預設為空表＝不偏好） */
export interface PersonaVenueConfig {
    /** 採用偏好的機率（0～1）；其餘情況回傳 undefined 走原流程 */
    chance: number;
    default: Record<string, number>;
    generals: Record<string, Record<string, number>>;
}

function weightOf(w: unknown): number {
    return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : 0;
}

/**
 * 從 candidates 中依武將偏好加權抽一個場景。
 * - 候選中沒有任何偏好場景（或偏好全為 0）：回傳 undefined，不呼叫 rng。
 * - 有偏好：先呼叫一次 rng 做機率閘（rng() < chance 才採用），通過後再呼叫一次 rng 做加權抽樣。
 * - 未通過機率閘：回傳 undefined。
 * - candidates 為空：回傳 undefined。
 */
export function pickPersonaVenue(
    generalId: string,
    candidates: string[],
    rng: () => number,
    config: PersonaVenueConfig,
): string | undefined {
    if (candidates.length === 0) return undefined;
    const table = config.generals[generalId] ?? config.default;
    const weighted = candidates
        .map((k) => ({ k, w: weightOf(table[k]) }))
        .filter((x) => x.w > 0);
    if (weighted.length === 0) return undefined;

    const gate = Math.min(1, Math.max(0, config.chance));
    if (!(rng() < gate)) return undefined;

    const total = weighted.reduce((s, x) => s + x.w, 0);
    const target = Math.min(0.999999999, Math.max(0, rng())) * total;
    let acc = 0;
    for (const x of weighted) {
        acc += x.w;
        if (target < acc) return x.k;
    }
    return weighted[weighted.length - 1].k;
}
