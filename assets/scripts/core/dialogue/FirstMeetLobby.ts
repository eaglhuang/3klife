// @spec-source → 武將台詞系統（PROG-2-9964）；初見台詞（PROG-2-11305）；大廳初見（PROG-2-11371）
/**
 * FirstMeetLobby — 大廳第一次看見武將時，播一次主角初見台詞（每武將一生一次）。純邏輯，不依賴 cc。
 * 與 LifeProtoScene.meetFirstTimeGeneral 同一套流程：先標記已初見，再取 first_meet_protagonist 句子，取到才顯示。
 * 同一武將連續觸發只會播一次：同步記在每個 session 的 claimed 集合，不等 session 的非同步寫入。
 */
import { isFirstYearLineSkipActive } from '../systems/FirstYearLineSkip';
import { firstYearOnlyMeetLineText, type MeetTextLookup } from './FirstYearMeetLines';
import { loadRecruitLine, type RecruitLineSource } from './RecruitLineSpeech';

/** 存檔側介面（GameSession 即符合）：已初見名單與標記 */
export interface FirstMeetSessionLike {
    readonly firstMeetGeneralIds: readonly string[];
    markGeneralFirstMet(generalId: string): Promise<boolean>;
}

export interface FirstMeetLobbyDeps {
    session: FirstMeetSessionLike;
    source: RecruitLineSource;
    /** 顯示一句台詞（呼叫端決定用 SHOW_TOAST 或其他樣式） */
    show: (text: string) => void;
    /** 第一年略過後本人沒有別句時的通用招呼（既有譯文） */
    fallback?: () => string;
    /** 第一年新句的譯文查詢（旗標關或沒給＝不用新句） */
    lookup?: MeetTextLookup;
    /** 呼叫端還活著才顯示（場景已銷毀就不顯示） */
    isAlive: () => boolean;
}

const claimedBySession = new WeakMap<FirstMeetSessionLike, Set<string>>();

/**
 * 看見某武將：尚未初見才播。回傳是否真的開始播（已見過回 false）。
 * 同一 session 內對同一武將只會回 true 一次。
 */
export function seeGeneralFirstMet(deps: FirstMeetLobbyDeps, generalId: string): boolean {
    if (!generalId) return false;
    const { session } = deps;
    let claimed = claimedBySession.get(session);
    if (!claimed) {
        claimed = new Set<string>();
        claimedBySession.set(session, claimed);
    }
    if (claimed.has(generalId) || session.firstMeetGeneralIds.includes(generalId)) return false;
    claimed.add(generalId);
    void session.markGeneralFirstMet(generalId);
    void loadRecruitLine(deps.source, generalId, 'first_meet_protagonist').then((pick) => {
        const skipActive = isFirstYearLineSkipActive();
        const firstYear = deps.lookup ? firstYearOnlyMeetLineText(generalId, pick !== null, skipActive, deps.lookup) : null;
        const text = firstYear ?? pick?.text ?? (skipActive ? deps.fallback?.() : undefined);
        if (text && deps.isAlive()) deps.show(text);
    });
    return true;
}
