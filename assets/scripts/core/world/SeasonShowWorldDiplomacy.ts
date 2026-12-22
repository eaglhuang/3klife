/**
 * SeasonShowWorldDiplomacy — 天下大勢的交易／送禮／外交事件 → 季末演出事件（PROG-2-10482，純邏輯，不依賴 cc）。
 * 只做顯示：不進傳聞、不改勢力模擬與存檔。
 */
import type { GradedEvent } from './SeasonShowTypes';

export const DIPLOMACY_SHOW_KINDS: readonly string[] = ['trade', 'gift', 'diplomacy', 'summit'];

/** WorldEvent 的子集（結構相容） */
export interface DiplomacyWorldEvent {
    readonly seq: number;
    readonly season: number;
    readonly kind: string;
    readonly nationId: string;
    readonly targetNationId?: string;
    readonly toCityId?: string;
}

export function diplomacyShowEvents(
    events: readonly DiplomacyWorldEvent[],
    seatCityOf: (nationId: string) => string | null | undefined,
    playerCityId: string | undefined,
): GradedEvent[] {
    const out: GradedEvent[] = [];
    for (const e of events) {
        const target = e.targetNationId;
        if (!DIPLOMACY_SHOW_KINDS.includes(e.kind) || !target) continue;
        const cityId = e.toCityId ?? (target === 'player' ? playerCityId : seatCityOf(target) ?? undefined);
        if (!cityId) continue;
        out.push({
            event: {
                id: `world:${e.season}:${e.seq}`, kind: e.kind, cityId,
                actorIds: [e.nationId, target], magnitude: 1, involvesPlayer: target === 'player',
            },
            grade: 'B',
            ruleId: 'world-diplomacy',
        });
    }
    return out;
}
