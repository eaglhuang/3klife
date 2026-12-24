/**
 * LifeButtonFont1223.test.ts — 生活層按鈕字級：字高至少是按鈕高的三成；尺寸改了字也要跟著變
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { BUTTON_FONT_MIN_RATIO, buttonFontSize } from '../assets/scripts/ui/life/LifeButtonFont';

const ROOT = path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos');
const read = (f: string): string => fs.readFileSync(path.join(ROOT, f), 'utf8');

export function createLifeButtonFont1223Suite(): TestSuite {
    const suite = new TestSuite('LifeButtonFont1223');

    suite.test('比例是三成', () => {
        assert.equals(0.3, BUTTON_FONT_MIN_RATIO);
    });

    suite.test('任何按鈕高、任何字級下限：字高 ≥ 按鈕高的三成（高 20 到 240，下限 12 到 34）', () => {
        for (let h = 20; h <= 240; h += 1) {
            for (let base = 12; base <= 34; base += 2) {
                const size = buttonFontSize(h, base);
                assert.isTrue(size >= h * BUTTON_FONT_MIN_RATIO, `h=${h} base=${base} 字級 ${size} 不到三成`);
                assert.isTrue(size >= base, `h=${h} base=${base} 字級 ${size} 低於下限`);
            }
        }
    });

    suite.test('大按鈕配小字會被撐大：實機的找人鈕（高 113）字級要到 34，返回鈕（高 90）要到 27', () => {
        assert.equals(34, buttonFontSize(113, 26));
        assert.equals(27, buttonFontSize(89.8, 24));
    });

    suite.test('小按鈕仍用字級下限，不會因為規則變得太大', () => {
        assert.equals(26, buttonFontSize(60, 26));
    });

    suite.test('找人鈕、略過鈕（新手教學兩種）、地圖返回鈕都走共用字級規則，改尺寸時會重排', () => {
        const find = read('LifeFindButton.ts');
        assert.contains(find, 'fitButtonLabel(label, box.w, box.h, FIND_FONT_BASE)');
        const guide = read('LifeFirstGuideView.ts');
        assert.contains(guide, 'fitButtonLabel(this._skip, s.w, s.h, 20)');
        assert.notContains(guide, 'fitLabel(this._skip');
        const hint = read('LifeFirstVisitHintView.ts');
        assert.contains(hint, 'fitButtonLabel(this._skip, skip.w, skip.h, 22)');
        assert.notContains(hint, 'fitLabel(this._skip');
        const city = read('LifeCityMapPanel.ts');
        assert.contains(city, 'fitButtonLabel(lb, w, h, 24, 6)');
    });

    return suite;
}
