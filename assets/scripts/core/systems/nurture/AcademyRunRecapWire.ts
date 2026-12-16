/**
 * AcademyRunRecapWire — 結業快照 → 回顧卡輸入，再組成畫面用的多行文字（純邏輯，不依賴 cc）。
 *
 * - 名稱類欄位（勁敵、教官）由呼叫端傳入已在地化的文字，這裡把同一段文字填進四語系欄位（畫面只用當前語系那一欄）。
 * - 勁敵：本局有贏過期中或期末才算 win，否則本局沒有勁敵紀錄就回 null（回顧卡顯示「沒有勁敵」那句）。
 * - 賭一把全勝、稱號名稱目前沒有存檔來源，先不給（回顧卡走對應的預設句）。
 */
import { buildRunRecap, type AcademyRecapLang, type AcademyRecapLocalized, type AcademyRunRecapCard, type AcademyRunRecapInput } from './AcademyRunRecap';
import { academyAchievementFacts } from './AcademyAchievementSettle';
import type { AcademyGrade } from './AcademyGraduation';
import { ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';

function allLangs(text: string): AcademyRecapLocalized {
    return { 'zh-TW': text, 'zh-CN': text, ja: text, en: text };
}

export interface AcademyRunRecapNames {
    /** 勁敵名稱（已在地化）；查不到時省略 */
    readonly rivalName?: string;
    /** 師恩最高的教官名稱（已在地化）；查不到時省略 */
    readonly topMentorName?: string;
}

/** 一局結業摘要。achievementIds＝本次新解鎖的成就。 */
export function academyRunRecapInputOf(
    snapshot: Readonly<AcademyStateSnapshot>,
    grade: AcademyGrade,
    achievementIds: readonly string[],
    names: AcademyRunRecapNames = {},
): AcademyRunRecapInput {
    const facts = academyAchievementFacts(snapshot);
    const topKey = ACADEMY_STAT_KEYS.reduce<AcademyStatKey>((best, key) => (snapshot.stats[key] > snapshot.stats[best] ? key : best), ACADEMY_STAT_KEYS[0]);
    const gratitude = Math.max(0, Math.floor(facts.mentorBondMax));
    const won = (snapshot.rivalWinTurns ?? []).length > 0;
    return {
        grade,
        titleName: null,
        mentorGratitude: gratitude,
        topMentorName: names.topMentorName ? allLangs(names.topMentorName) : null,
        achievementIds,
        rival: names.rivalName ? { name: allLangs(names.rivalName), result: won ? 'win' : 'lose' } : null,
        topStat: { key: topKey, value: snapshot.stats[topKey] },
        midtermPerfect: facts.midtermPerfect,
        flawlessYear: facts.flawlessYear,
        neverOuting: (snapshot.outingUsedSeasons ?? []).length === 0,
    };
}

/** 回顧卡轉成畫面文字：五行重點＋空一行＋總評 */
export function academyRunRecapText(card: Readonly<AcademyRunRecapCard>): string {
    return [...card.highlights, '', card.summary].join('\n');
}

export function buildAcademyRunRecapText(
    snapshot: Readonly<AcademyStateSnapshot>,
    grade: AcademyGrade,
    achievementIds: readonly string[],
    lang: AcademyRecapLang,
    names: AcademyRunRecapNames = {},
): string {
    return academyRunRecapText(buildRunRecap(academyRunRecapInputOf(snapshot, grade, achievementIds, names), lang));
}
