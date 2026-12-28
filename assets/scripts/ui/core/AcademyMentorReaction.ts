/**
 * AcademyMentorReaction — 一堂課結算後，導師依結果說一句（純邏輯）。
 * 台詞只用既有台詞庫（MentorReactionLines／instructor-reaction-lines.json）：靈感閃光（頓悟）、賭一把大成功、賭一把失敗；
 * 其他結果沒有台詞就不說。開關預設關。
 */
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import { listInstructorReactionLines, type InstructorReactionKind, type InstructorReactionLocale } from '../../core/systems/MentorReactionLines';
import { isAdultId, isLineBlockedFor } from '../../core/systems/AdultGate';

/** 只有預覽版帶 ?mentorReaction=1 才開 */
export function mentorReactionEnabled(isPreview: boolean, search: string | null | undefined): boolean {
    return isPreview === true && /(?:^|[?&])mentorReaction=1(?:&|$)/.test(search ?? '');
}

/** 這一步要說的那句；沒有回 null。studentId 用來過未成年檢查（擋到的句子不抽） */
export function mentorReactionLineOf(
    prev: Readonly<AcademyStateSnapshot>,
    next: Readonly<AcademyStateSnapshot>,
    locale: InstructorReactionLocale,
): string | null {
    let kind: InstructorReactionKind;
    let seed: number;
    const gamble = next.gambleLastResult;
    const fx = next.lastTrainFx;
    if (gamble && gamble.outcome !== 'safe' && gamble.eventId !== prev.gambleLastResult?.eventId) {
        // 這兩類台詞整批是下注語氣：未滿 18 歲或年齡不明的學生不說
        if (!isAdultId(next.childId)) return null;
        kind = gamble.outcome === 'bigSuccess' ? 'gambleBigSuccess' : 'gambleFail';
        seed = next.currentTurn;
    } else if (fx?.breakthrough && fx.turn !== prev.lastTrainFx?.turn) {
        kind = 'inspiration';
        seed = fx.breakthrough.lineIndex;
    } else {
        return null;
    }
    const lines = listInstructorReactionLines(kind, locale).filter((line) => !isLineBlockedFor(next.childId, line));
    return lines.length > 0 ? lines[Math.abs(Math.trunc(seed)) % lines.length] : null;
}
