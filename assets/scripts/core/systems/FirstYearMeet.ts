/**
 * FirstYearMeet — 第一年春天在大街上認識六少年（純邏輯，不依賴 cc）。
 *
 * - 只給新流程存檔的第一年：每次進大街取下一位還沒認識的少年，交情 +10，每人一次。
 * - 春天（第 1 季）要推進前還有人沒認識，一次補完，六人一定都遇得到。
 * - 不加存檔欄位：在已初見名單 firstMeetGeneralIds 記 `street:<id>`。
 */
import { isAbducted } from './OpeningStory';
import { firstYearFlowConfig } from './FirstYearFlow';
import { withSavesHeld } from './SavesHeld';

export const STREET_MEET_PREFIX = 'street:';
export const STREET_MEET_FRIENDSHIP = 10;

export interface YouthMeetSession {
    isCivilianYear(): boolean;
    readonly gameTime: { currentSeason: number };
    readonly roster: ReadonlyArray<{ id: string; name?: string }>;
    readonly firstMeetGeneralIds: readonly string[];
    markGeneralFirstMet(generalId: string): Promise<boolean>;
}

/** 還沒在街上認識、而且在名冊裡的少年（照入冊順序）；不是新流程第一年回空陣列 */
export function pendingStreetYouths(session: YouthMeetSession): string[] {
    if (!session.isCivilianYear()) return [];
    const met = session.firstMeetGeneralIds;
    const owned = session.roster.map((g) => g.id);
    return firstYearFlowConfig().youthIds.filter((id) => !isAbducted(id) && owned.indexOf(id) >= 0 && met.indexOf(STREET_MEET_PREFIX + id) < 0);
}

/** 春天結束前（即將推進第 1 季）要補完的人 */
export function youthsDueBeforeSummer(session: YouthMeetSession): string[] {
    return session.gameTime.currentSeason === 1 ? pendingStreetYouths(session) : [];
}

/** 記下認識並加交情；同一人第二次呼叫不再加。交情要先加，接著的存檔才帶得到 */
export async function claimYouthMeet(
    session: YouthMeetSession, addFriendship: (generalId: string, delta: number) => void, generalId: string,
): Promise<boolean> {
    if (pendingStreetYouths(session).indexOf(generalId) < 0) return false;
    // 好感和兩個記號寫同一筆：分開落盤時中途關掉，會留下「加了好感、沒記 street:」而再領一次
    await withSavesHeld(session, async () => {
        addFriendship(generalId, STREET_MEET_FRIENDSHIP);
        // 一般初見也記下：第二年起不會再對他講一次初見台詞
        await session.markGeneralFirstMet(generalId);
        await session.markGeneralFirstMet(STREET_MEET_PREFIX + generalId);
    });
    return true;
}
