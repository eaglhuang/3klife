// @spec-source → 武將台詞系統（PROG-2-9964）；招募／升星／初見／外派情境台詞（PROG-2-11247）
/**
 * RecruitLineSpeech — 招募情境台詞的純邏輯（不依賴 cc）。
 * - topRarityGeneralId：十連等多位武將同時出現時，只挑最高稀有度那位說話（同稀有度取先出現的）。
 * - loadRecruitLine：先確保情境檔已載入，再同步取句；取不到回 null，呼叫端退回既有文案。
 */
import type { GeneralConfig, GeneralDetailRarityTier } from '../models/GeneralUnit';
import { inferRarityTier } from '../gacha/GachaRarity';
import type { RecruitLinePick, RecruitLineSituation } from './RecruitLineService';

const RARITY_RANK: Record<GeneralDetailRarityTier, number> = {
    common: 0,
    rare: 1,
    epic: 2,
    legendary: 3,
    mythic: 4,
};

/** 一批武將 id 中稀有度最高的那位；找不到武將資料的 id 略過；全部找不到回 null。 */
export function topRarityGeneralId(ids: readonly string[], generals: readonly GeneralConfig[]): string | null {
    let best: { id: string; rank: number } | null = null;
    for (const id of ids) {
        const general = generals.find((g) => g.id === id);
        if (!general) continue;
        const rank = RARITY_RANK[inferRarityTier(general)] ?? 0;
        if (!best || rank > best.rank) best = { id, rank };
    }
    return best?.id ?? null;
}

/** 台詞來源的最小介面（RecruitLineService 即符合） */
export interface RecruitLineSource {
    ensure(situation: RecruitLineSituation): Promise<boolean>;
    pick(generalId: string, situation: RecruitLineSituation, lastLineId?: string | null): RecruitLinePick | null;
}

/** 先確保情境檔已載入再取句；任何失敗都回 null，不丟例外。 */
export async function loadRecruitLine(
    source: RecruitLineSource,
    generalId: string,
    situation: RecruitLineSituation,
    lastLineId: string | null = null,
): Promise<RecruitLinePick | null> {
    try {
        await source.ensure(situation);
        return source.pick(generalId, situation, lastLineId);
    } catch {
        return null;
    }
}
