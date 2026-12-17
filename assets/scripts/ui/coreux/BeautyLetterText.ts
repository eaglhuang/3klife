// @spec-source → 紅顏來信新版型（PROG-2-12467）
/** BeautyLetterText — 紅顏來信頁的繁中備援；申請檔 i18n-requests/PROG-2-12467.json 與此同值。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const BEAUTY_LETTER_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.beautyLetter.title': '紅顏來信',
    'ui.beautyLetter.sub': '有人寫信給你',
    'ui.beautyLetter.from': '{0}寫給你的信',
    'ui.beautyLetter.fare': '旅費 {0}',
    'ui.beautyLetter.closed': '還沒開放，現在按了不會收錢',
    'ui.beautyLetter.go': '赴約',
    'ui.beautyLetter.no': '婉拒',
} as const);

export type BeautyLetterTextKey = keyof typeof BEAUTY_LETTER_TEXT;
export type BeautyLetterT = UxT<BeautyLetterTextKey>;
export const beautyLetterText = (lookup?: UxLookup): BeautyLetterT => uxText(BEAUTY_LETTER_TEXT, lookup);
