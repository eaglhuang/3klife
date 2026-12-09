// @spec-source → 武將街頭讚嘆台詞規格書（PROG-2-10373）
/**
 * StreetPraiseHost — 市井大街的路人讚嘆主機（純邏輯，不依賴 cc，可直接在 tests 跑）
 *
 * 職責：持有 StreetPraise 的記憶體狀態（不寫存檔，每季歸零由 season 參數驅動），
 * 對外提供 tryPraiseAny：從候選路人裡挑第一位「可以講」的，回傳台詞與快取鍵。
 * 不負責：畫泡泡（StreetQHeadProto）、決定誰練了什麼（呼叫端傳入練習結果）。
 */
import { createStreetPraiseState, decideStreetPraise } from '../../core/dialogue/StreetPraise';
import type { StreetPraiseData, StreetPraiseGender, StreetPraiseInput, StreetPraiseState } from '../../core/dialogue/StreetPraise';

/** 候選路人（不含練習者本人） */
export interface StreetPraiseCandidate {
    generalId: string;
    personality: string;
    gender: StreetPraiseGender;
}

/** 這次被看見的練習：技能與練習後等級（作品詞條目前街道尚未接入） */
export interface StreetPraiseOpportunity {
    skillId: string;
    skillLevel: number;
}

export interface StreetPraiseHit {
    speakerId: string;
    /** 台詞 i18n key（顯示前由呼叫端翻譯） */
    textKey: string;
    cacheKey: string;
}

export class StreetPraiseHost {
    private state: StreetPraiseState = createStreetPraiseState();

    constructor(private readonly data: StreetPraiseData) {}

    /** 目前狀態（給除錯與測試讀取；不可拿來改） */
    public snapshot(): StreetPraiseState {
        return this.state;
    }

    /** 單一路人嘗試講話；成功才寫回狀態。 */
    public tryPraise(input: StreetPraiseInput, season: number, nowMs: number) {
        const d = decideStreetPraise(input, this.state, this.data, season, nowMs);
        if (d.ok) this.state = d.nextState;
        return d;
    }

    /** 依候選順序找第一位可以講的路人；都不行回 null。 */
    public tryPraiseAny(
        candidates: readonly StreetPraiseCandidate[],
        opportunity: StreetPraiseOpportunity,
        season: number,
        nowMs: number,
    ): StreetPraiseHit | null {
        for (const c of candidates) {
            const d = this.tryPraise({ ...c, skillId: opportunity.skillId, skillLevel: opportunity.skillLevel }, season, nowMs);
            if (d.ok) return { speakerId: c.generalId, textKey: d.textKey, cacheKey: d.cacheKey };
        }
        return null;
    }
}
