/**
 * ChildLookStory — 孩子長到 11、15 歲時的季劇情卡（純邏輯，不依賴 cc）
 *
 * 總開關是 data/child-look-story.json 的 enabled，預設關。每季重新由年齡推，看過沿用 storyMeta.seen，
 * 這一季被別的卡擠掉，下一季還在。
 */
import { CHILD_LOOK_CARD_IDS, pendingChildLookCard } from './ChildLook';
import { FIRST_YEAR_ENTRUSTED_CHILD } from './FirstYearFlow';
import type { SeasonStoryCard } from './SeasonStoryEvents';

export interface ChildLookStoryTable {
    readonly schemaVersion: number;
    readonly enabled: boolean;
    readonly events: ReadonlyArray<{ readonly id: string; readonly titleKey: string; readonly bodyKey: string }>;
}

export function pickChildLookStory(
    table: ChildLookStoryTable,
    year: number,
    season: number,
    roster: ReadonlyArray<{ readonly id: string; readonly name?: string; readonly age?: number }>,
    seen: (cardId: string) => boolean,
): SeasonStoryCard | null {
    if (table?.enabled !== true) return null;
    const child = roster.find((g) => g.id === FIRST_YEAR_ENTRUSTED_CHILD.id);
    if (!child) return null;
    const stage = pendingChildLookCard(child.age, seen);
    const event = stage === null ? undefined : table.events.find((row) => row.id === CHILD_LOOK_CARD_IDS[stage]);
    if (!event) return null;
    return { ...event, year, season, clueId: `LOOK-${event.id}`, generalIds: [child.id], generalId: child.id, generalName: child.name ?? '' };
}
