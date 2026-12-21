// @spec-source → 年終守城預告（總 PM 12/20 暫定：第3季結束季報加一封信；第4季期間大廳頂部倒數條）；裁決見 YearEndDefense.ts
/**
 * YearEndDefenseNotice — 年終守城事前預告的觸發判斷（純函式，不依賴 cc，可直接單元測試）。
 *
 * 兩件預告（文字 key 由翻譯管理員加入四語，程式只引用 key）：
 *   1. 第 3 季結束的季報加一封信：「年終守城將於本年第4季末開打，請整備兵力」（key: yearEndDefense.notice.letter）。
 *   2. 第 4 季期間大廳頂部常駐倒數條：「年終守城：本季結束開戰」（key: yearEndDefense.notice.bar）。
 *
 * Unity 對照：像在 Timeline 的特定季節點發一封信、並在 HUD 上掛一條條件顯示的橫幅。
 */
import { YEAR_END_DEFENSE_SEASON, isYearEndDefenseDue } from './YearEndDefense';

/** 季報信的文字 key（翻譯管理員加四語） */
export const YEAR_END_NOTICE_LETTER_KEY = 'yearEndDefense.notice.letter';
/** 大廳頂部倒數條的文字 key（翻譯管理員加四語） */
export const YEAR_END_NOTICE_BAR_KEY = 'yearEndDefense.notice.bar';

/** 第 3 季結束的那一刻（季節從 3 轉到 4）要送季報預告信 */
export function shouldSendYearEndNoticeLetter(prevSeason: number, newSeason: number): boolean {
    return prevSeason === YEAR_END_DEFENSE_SEASON - 1 && newSeason === YEAR_END_DEFENSE_SEASON;
}

/** 第 4 季期間、今年還沒守過城：大廳頂部顯示倒數條 */
export function shouldShowYearEndNoticeBar(time: { currentYear: number; currentSeason: number }, foughtYear: number): boolean {
    return isYearEndDefenseDue(time, foughtYear);
}
