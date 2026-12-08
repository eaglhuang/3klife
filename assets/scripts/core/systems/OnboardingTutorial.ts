// @spec-source → MVP遊戲驗證規格書 §E #11 之後的「開場新手引導：最基礎的 3 段式引導」§G；新手開場規格書 §18.3 教學引導正式版；WBS v3 MVP-11
/**
 * OnboardingTutorial — 新手 3 段式引導（首次進入依序出現）純邏輯，不依賴 cc。
 *
 * 三段文字取自新手開場規格書 §18.3 的三個段落。
 * 已接到大廳（LobbyOpeningPanels → OnboardingFlowController）與存檔（acknowledgeOnboarding）；
 * 畫面文字以 key 查 i18n（ui.onboarding.*，四語系），text 只作繁中後備。
 *
 * Unity 對照：像 Tutorial 的 [Serializable] class TutorialProgress { int step; bool done; }，
 * 每次按「下一步」呼叫一次純函式，UI 只讀 currentSegment 顯示。
 */

export interface OnboardingSegment {
    id: 'fate' | 'growth' | 'legacy';
    /** i18n 鍵（ui.onboarding.<id>.text）。 */
    key: string;
    /** 規格 §18.3 的正式版文字（zh-TW），翻譯缺鍵時的後備。 */
    text: string;
}

export const ONBOARDING_SEGMENTS: readonly OnboardingSegment[] = Object.freeze([
    {
        id: 'fate',
        key: 'ui.onboarding.fate.text',
        text: '你已經獲得第一位宿命之將，也看見了因子的力量。',
    },
    {
        id: 'growth',
        key: 'ui.onboarding.growth.text',
        text: '接下來，請帶領你的名將在戰場上成長，讓家族在傳承中變強。',
    },
    {
        id: 'legacy',
        key: 'ui.onboarding.legacy.text',
        text: '真正的三國，不只是在戰鬥，而是在決定未來由誰延續。',
    },
]);

export interface OnboardingState {
    /** 下一段要顯示的索引；等於段數時表示已完成。 */
    nextIndex: number;
    /**
     * 教學剛結束、玩家還沒走向第一戰（PROG-2-10067）：true 時大廳「出征」鈕脈動＋史小境提示。
     * 只在最後一段確認時設為 true，點出征或進戰鬥後清掉；舊存檔沒有此欄位，一律視為 false（不會對老玩家補提示）。
     */
    sortieHintPending?: boolean;
}

export type OnboardingRejectReason = 'out-of-order' | 'already-complete';

export interface OnboardingResult {
    state: OnboardingState;
    ok: boolean;
    reason?: OnboardingRejectReason;
    /** 本次確認的段落；只有 ok 時有值。 */
    acknowledged?: OnboardingSegment;
    completed: boolean;
}

export const FRESH_ONBOARDING: Readonly<OnboardingState> = Object.freeze({ nextIndex: 0 });

export function isOnboardingComplete(state: OnboardingState): boolean {
    return state.nextIndex >= ONBOARDING_SEGMENTS.length;
}

/** 目前要顯示的段落；已完成時為 null。 */
export function currentOnboardingSegment(state: OnboardingState): OnboardingSegment | null {
    return isOnboardingComplete(state) ? null : ONBOARDING_SEGMENTS[state.nextIndex];
}

/**
 * 確認某一段已看過。必須依序確認，跳段或重複確認都被拒絕。
 * 回傳新狀態，不改輸入、不用亂數、不寫存檔。
 */
export function acknowledgeOnboardingSegment(source: OnboardingState, segmentId: OnboardingSegment['id']): OnboardingResult {
    const state = { ...source };
    if (isOnboardingComplete(source)) {
        return { state, ok: false, reason: 'already-complete', completed: true };
    }
    const expected = ONBOARDING_SEGMENTS[source.nextIndex];
    if (expected.id !== segmentId) {
        return { state, ok: false, reason: 'out-of-order', completed: false };
    }
    state.nextIndex = source.nextIndex + 1;
    if (isOnboardingComplete(state)) state.sortieHintPending = true;
    return { state, ok: true, acknowledged: expected, completed: isOnboardingComplete(state) };
}

/**
 * 是否該顯示「去出征」提示：教學已完成、提示尚未被消掉、且玩家還沒打贏過任何關卡
 * （已有戰績的玩家即使欄位殘留也不再提示）。
 */
export function isSortieHintActive(state: OnboardingState, clearedStageCount: number): boolean {
    return state.sortieHintPending === true && isOnboardingComplete(state) && clearedStageCount <= 0;
}

/** 玩家點了出征或進了戰鬥：關閉提示。沒有待辦提示時回傳同值副本。 */
export function completeSortieHint(source: OnboardingState): OnboardingState {
    const { sortieHintPending: _pending, ...rest } = source;
    return rest;
}

/**
 * 讀取存檔欄位時的防呆：非整數、負數或超出段數的值一律視為重新開始，避免卡在引導中。
 */
export function normalizeOnboardingState(raw: unknown): OnboardingState {
    if (typeof raw !== 'object' || raw === null) return { ...FRESH_ONBOARDING };
    const value = (raw as { nextIndex?: unknown }).nextIndex;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return { ...FRESH_ONBOARDING };
    const nextIndex = Math.min(value, ONBOARDING_SEGMENTS.length);
    // 欄位只在確實為 true 且教學已完成時保留；缺欄位（舊存檔）或其他值一律當作沒有提示
    const pending = (raw as { sortieHintPending?: unknown }).sortieHintPending === true && nextIndex >= ONBOARDING_SEGMENTS.length;
    return pending ? { nextIndex, sortieHintPending: true } : { nextIndex };
}
