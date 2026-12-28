/**
 * RedLetterGameBridge — 遊戲接真紀錄的接線點（預設關閉，未接入任何場景）
 *
 * 作用：把遊戲內的真紀錄（好感、季節、心情、互動紀錄、年齡）轉成與網頁「情況設定」相同的
 * RedLetterSituation，再交給 composeRedLetter。網頁與遊戲走同一組接口，拼出的信逐字相同。
 *
 * 不 import cc、不讀寫存檔、不改 LobbyScene／LifeLayerModel。呼叫端（之後接線時）只要：
 *   1. 實作 RedLetterGameSource（薄包裝既有 FriendshipService／時間系統／互動紀錄）。
 *   2. 呼叫 composeFromGame；RED_LETTER_BRIDGE_ENABLED 為 false 時回傳 null，不產生任何結果。
 */
import type { RedLetterEntry } from './RedLetterLogic';
import {
    composeLetterWithNoteFallback,
    type RedLetterComposeInput,
    type RedLetterComposeResult,
    type RedLetterContent,
    type RedLetterEventKind,
    type RedLetterMood,
    type RedLetterSeason,
    type RedLetterSituation,
} from './RedLetterComposer';
import type { RedLetterInteraction } from './RedLetterLogic';
import {
    computeAttitude,
    hasRecentInteraction,
    lastInteractionDayOf,
    lastInteractionOf,
    MAJOR_WINDOW_SEASONS,
    pendingMajorEvent,
    type RedLetterMajorEvent,
    type RedLetterPendingMajor,
} from './RedLetterAttitude';

/** 與 RED_LETTER_UI_ENABLED 同層的旗標；內容審過、接線驗過才改 true */
export const RED_LETTER_BRIDGE_ENABLED: boolean = false;

/** 遊戲端來源（由接線時實作；目前 master 沒有的欄位以 null／空陣列代替） */
export interface RedLetterGameSource {
    friendship(personId: string): number;
    /** 基礎信任（尚無來源時回 null，用 content 的預設） */
    trustBase(personId: string): number | null;
    season(): RedLetterSeason;
    /** 心情；沒有來源（人物不在名冊）回 null，buildSituationFromGame 不組情況＝不寄 */
    mood(personId: string): RedLetterMood | null;
    /** 互動紀錄（work／gift／battle／festival／practice／chat）；neglect／quarrel 尚無來源 */
    interactions(personId: string): readonly RedLetterInteraction[];
    /** 年齡；沒有年齡資料回 null（由 resolveAgeForRomance 處理，30 不特別對待） */
    age(personId: string): number | null;
    playerAge(): number | null;
    /** 今天第幾日（態度與最近互動的距今天數用；day＝季序×90） */
    today(): number;
    /**
     * 大事候選（喪事、成婚、勝敗、失城等；day＝發生季序×90）。沒有任何紀錄回 null。
     * 可選：未實作時視為沒有大事。
     */
    majorEvents?(personId: string): readonly RedLetterMajorEvent[] | null;
}

/**
 * 這封信要不要提大事，並挑出那一件。
 * - 最近兩封（history 末兩筆）已有大事信，且沒有更重的新事 → 不再提（寧可少提，不可重複講）。
 *   目前信件紀錄只有 major 布林值，分不出「更重」，故一律不提（v67 待補種類欄位）。
 * - 窗口：本季或上一季（pendingMajorEvent 的 windowSeasons）；優先序取最重一件。
 */
export function majorForLetter(
    src: RedLetterGameSource,
    personId: string,
    today: number,
    history: readonly RedLetterEntry[],
): RedLetterPendingMajor | null {
    if (history.slice(-2).some((e) => e.major === true)) return null;
    const events = src.majorEvents?.(personId) ?? null;
    if (!events || events.length === 0) return null;
    return pendingMajorEvent(events, today, [], MAJOR_WINDOW_SEASONS);
}

/** 能當往事的互動種類（有往事段池）；practice／chat 只進「最近互動」句，不進往事 */
const MEMORY_KINDS: ReadonlySet<string> = new Set<string>(['work', 'gift', 'battle', 'festival']);

/** 互動紀錄 → 往事種類（去重、保持出現順序） */
export function eventsFromInteractions(
    personId: string,
    interactions: readonly RedLetterInteraction[],
): RedLetterEventKind[] {
    const out: RedLetterEventKind[] = [];
    for (const it of interactions) {
        if (it.personId !== personId) continue;
        if (!MEMORY_KINDS.has(it.kind)) continue;
        const k = it.kind as RedLetterEventKind;
        if (out.indexOf(k) < 0) out.push(k);
    }
    return out;
}

/** 組出情況；旗標關閉回傳 null */
export function buildSituationFromGame(
    src: RedLetterGameSource,
    content: RedLetterContent,
    personId: string,
    seq: number,
    enabled: boolean = RED_LETTER_BRIDGE_ENABLED,
): RedLetterSituation | null {
    if (!enabled) return null;
    const mood = src.mood(personId);
    if (mood === null) return null;
    return {
        personId,
        seq,
        season: src.season(),
        friendship: src.friendship(personId),
        trust: src.trustBase(personId) ?? content.segments.trust.base,
        mood,
        events: eventsFromInteractions(personId, src.interactions(personId)),
        playerAge: src.playerAge(),
        personAge: src.age(personId),
    };
}

/** 遊戲端拼信入口；旗標關閉回傳 null（不拼、不寫任何紀錄） */
export function composeFromGame(
    src: RedLetterGameSource,
    content: RedLetterContent,
    personId: string,
    seq: number,
    history: readonly RedLetterEntry[],
    recent: RedLetterComposeInput['recent'],
    rng: () => number,
    enabled: boolean = RED_LETTER_BRIDGE_ENABLED,
): RedLetterComposeResult | null {
    const situation = buildSituationFromGame(src, content, personId, seq, enabled);
    if (!situation) return null;
    // 遊戲端一律帶態度（關係與最近互動算出）；算不出來（沒有互動資料等）用「普通」
    const today = src.today();
    const ints = src.interactions(personId);
    const lastDay = lastInteractionDayOf(ints, today);
    const computable = Number.isFinite(situation.friendship) && Number.isFinite(situation.trust);
    // 算不出來（數值非有限）＝預設普通：交情 100、信任 49、無互動即為普通（見 RedLetterAttitude 分界測試）
    const attitude = !computable
        ? computeAttitude({ friendship: 100, trust: 49, mood: 'normal', lastInteractionDay: null, today })
        : computeAttitude({ friendship: situation.friendship, trust: situation.trust, mood: situation.mood, lastInteractionDay: lastDay, today });
    const last = lastInteractionOf(ints, today);
    return composeLetterWithNoteFallback({
        content,
        situation,
        history,
        recent,
        rng,
        attitude,
        major: majorForLetter(src, personId, today, history),
        lastInteraction: last ? { kind: last.kind, ago: today - last.day, id: last.id, day: last.day } : null,
        hasRecentInteraction: hasRecentInteraction(ints, today),
    });
}
