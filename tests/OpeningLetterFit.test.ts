// @spec-source → 總PM 12/27 15:00：開場信 390×844 末句被按鈕切掉
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { OPENING_LETTER_PAGE as PAGE, openingLetterTextHeight, openingLetterViewHeight, splitLetterParagraphs } from '../assets/scripts/core/systems/OpeningLetter';
import { openingLetterBodyWithFunLine } from '../assets/scripts/core/systems/FunLineLibrary';
import { estimateTextWidth } from '../assets/scripts/ui/core/PremiumKitLogic';
import { uiPopupLayout, uiSafeInsets } from '../assets/scripts/ui/kit/UiKitLogic';

/** 以 css px 量（cssScale＝1）：彈窗內容區扣掉按鈕後放信文 */
const measure = (w: number, h: number, safe: number, uid: string) => {
    const host = { width: w, height: h };
    const portrait = h > w;
    const reported = portrait ? { left: 0, right: 0, top: safe, bottom: 0 } : { left: safe, right: safe, top: 0, bottom: 0 };
    const view = { key: 'openingLetter', size: 'full' as const, title: { literal: '信' }, close: { corner: false, mask: false }, back: false };
    const content = uiPopupLayout(host, uiSafeInsets(host, reported, 1), 1, view).content;
    const strings = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/i18n/zh-TW.json'), 'utf8'));
    const body = openingLetterBodyWithFunLine((strings.strings ?? strings)['copy.letter.opening.body'], uid);
    const textH = openingLetterTextHeight(splitLetterParagraphs(body), Math.min(content.w, PAGE.maxWidth), estimateTextWidth);
    const available = content.h - PAGE.button - PAGE.gap;
    return { textH, available, viewH: openingLetterViewHeight(available, textH, PAGE.line) };
};
/** uid 字元碼決定接哪一句：五句都量 */
const UIDS = ['', 'a', 'b', 'c', 'd', 'e'];

export function createOpeningLetterFitSuite(): TestSuite {
    const suite = new TestSuite('OpeningLetterFit（開場信末句不被切）');

    suite.test('直拿 390×844（安全區 0／47）整封放得下，不用捲', () => {
        for (const safe of [0, 47]) for (const uid of UIDS) {
            const m = measure(390, 844, safe, uid);
            assert.isTrue(m.textH <= m.available, `safe=${safe} uid=${uid} 信高 ${m.textH} > 可視 ${m.available}`);
        }
    });

    suite.test('橫拿 844×390（安全區 0／47）要捲，可視區對齊整行、不停在半行', () => {
        for (const safe of [0, 47]) {
            const m = measure(844, 390, safe, 'a');
            assert.isTrue(m.textH > m.viewH);
            assert.equals(0, m.viewH % PAGE.line);
            assert.isTrue(m.viewH >= PAGE.line * 5 && m.viewH <= m.available, String(m.viewH));
        }
    });

    return suite;
}
