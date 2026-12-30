// @spec-source → 抽將結果新版型（PROG-2-12471）
/** DrawResultText — 抽將結果頁的文字。標題、新／重複、再抽十連、看升星沿用 GachaResultTexts。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const DRAW_RESULT_TEXT = {
    'ui.drawres.keep': '收下',
    'ui.drawres.again': '再抽一次',
    'ui.drawres.hint': '點一位武將，看他的詳情',
    'ui.drawres.detail': '武將詳情',
    'ui.drawres.detailSub': '第 {0} 位，共 {1} 位',
    'ui.drawres.list': '回結果',
    'ui.drawres.prev': '上一位',
    'ui.drawres.next': '下一位',
    'ui.drawres.heart': '心裡話：{0}',
} as const;
export type DrawResultTextKey = keyof typeof DRAW_RESULT_TEXT;
export type DrawResultT = UxT<DrawResultTextKey>;

export const drawResultText = (lookup?: UxLookup): DrawResultT => uxText(DRAW_RESULT_TEXT, lookup);
