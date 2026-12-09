/**
 * StreetPraiseTrigger — 玩家作品賣出、技能升階時，街上路人有機會冒出一句稱讚（純函式，不依賴 cc）。
 *
 * 規則：
 *   - 說話的是路人（不能是作品主人自己）；路人從可選名單中依亂數挑一位。
 *   - 先過 data.triggerChance 機率，再交給 decideStreetPraise 判斷冷卻、季上限、不連講與台詞。
 *   - 台詞、冷卻、機率全在 data/street-praise-lines.json，本檔不寫死數值。
 *
 * 呼叫端（生活圈場景）負責：把 nextState 存回去、把 text 顯示在既有的台詞泡泡。
 */
import { decideStreetPraise } from './StreetPraise';
import type { StreetPraiseData, StreetPraiseGender, StreetPraiseRarity, StreetPraiseState } from './StreetPraise';

/** 可以路過開口的武將（個性與性別決定台詞格）。 */
export interface StreetPraisePasserby {
    generalId: string;
    personality: string;
    gender: StreetPraiseGender;
}

/** 觸發事件：作品主人、技能、等級與（若有）作品資訊。 */
export interface StreetPraiseEvent {
    ownerId: string;
    skillId: string;
    /** 技能等級（技能升階事件用；作品事件可省略） */
    skillLevel?: number;
    work?: { workId: string; rarity: StreetPraiseRarity };
}

export interface StreetPraisePlan {
    /** 台詞 i18n key，由呼叫端翻譯（應景層可改用應景句） */
    textKey: string;
    speakerId: string;
    nextState: StreetPraiseState;
}

/**
 * 規劃一次街頭稱讚。回傳 null 代表這次不講（機率未中、無路人、冷卻中、台詞不符等）。
 * rng 必須回傳 [0,1)；同種子同結果。
 */
export function planStreetPraise(
    event: StreetPraiseEvent,
    passersby: readonly StreetPraisePasserby[],
    state: StreetPraiseState,
    data: StreetPraiseData,
    season: number,
    nowMs: number,
    rng: () => number,
): StreetPraisePlan | null {
    if (rng() >= data.triggerChance) return null;
    const candidates = passersby.filter((p) => p.generalId !== event.ownerId);
    if (candidates.length === 0) return null;
    const speaker = candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))];
    const decision = decideStreetPraise({
        generalId: speaker.generalId,
        personality: speaker.personality,
        gender: speaker.gender,
        skillId: event.skillId,
        skillLevel: event.skillLevel,
        work: event.work,
    }, state, data, season, nowMs);
    if (!decision.ok) return null;
    return { textKey: decision.textKey, speakerId: speaker.generalId, nextState: decision.nextState };
}

/**
 * 街頭稱讚的最終顯示文字：與 AvatarTalk 同一順序，應景句（換季／節慶當天）優先，沒有才用台詞 key 翻譯。
 * festive 為 FestiveLineService.pick 的結果（今天不是應景日或檔未載入時為 null）。
 */
export function resolvePraiseText(textKey: string, festive: { text: string } | null, translate: (key: string) => string): string {
    if (festive && festive.text.trim()) return festive.text;
    return translate(textKey);
}
