/** SettingsBackupHintAlwaysVisible.test.ts — 存檔備份頁：「要讀回匯出的檔案，請到標題畫面」不受匯出後狀態文字影響，且與狀態文字不相交。 */
import { assert, TestSuite } from './TestRunner';
import { backupHintLayout, settingsBackupScreen } from '../assets/scripts/ui/coreux/SettingsLayout';
import { SETTINGS_TEXT, settingsText } from '../assets/scripts/ui/coreux/SettingsText';
import { uxFrame, type UxItem, type UxRect } from '../assets/scripts/ui/coreux/UxDraw';

const t = settingsText();
const HINT = SETTINGS_TEXT['ui.settings.import.where'];
const STATUS = '已匯出存檔，請妥善保管。';
const PHONE = { w: 390, h: 844 };
const LANDSCAPE = { w: 844, h: 390 };

const overlaps = (a: UxRect, b: UxRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const textBoxes = (items: readonly UxItem[]): { text: string; box: UxRect }[] => items.flatMap((d) => (d.k === 'text' ? [{ text: d.text, box: { x: d.x, y: d.y, w: d.w, h: d.h } }] : []));

export function createSettingsBackupHintAlwaysVisibleSuite(): TestSuite {
    const suite = new TestSuite('SettingsBackupHintAlwaysVisible（備份頁提示常駐）');

    suite.test('匯出後有狀態文字：提示仍顯示（手機 390×844 與橫屏 844×390）', () => {
        for (const v of [PHONE, LANDSCAPE]) {
            const f = uxFrame(v.w, v.h);
            const layout = backupHintLayout(f, 300, false, STATUS);
            assert.isTrue(layout.hintVisible);
            assert.isTrue(layout.statusBox !== null);
        }
    });

    suite.test('提示與狀態文字互不相交（多個起點 y，兩種視埠）', () => {
        for (const v of [PHONE, LANDSCAPE]) {
            const f = uxFrame(v.w, v.h);
            for (const y of [0, 120, 300, 520]) {
                const layout = backupHintLayout(f, y, false, STATUS);
                assert.isTrue(layout.hintBox !== null && layout.statusBox !== null);
                assert.isFalse(overlaps(layout.hintBox as UxRect, layout.statusBox as UxRect));
                assert.isTrue((layout.statusBox as UxRect).y >= (layout.hintBox as UxRect).y + (layout.hintBox as UxRect).h);
            }
        }
    });

    suite.test('可匯入時不畫提示；沒有狀態文字時只有提示', () => {
        const f = uxFrame(PHONE.w, PHONE.h);
        assert.isFalse(backupHintLayout(f, 300, true, '').hintVisible);
        const onlyHint = backupHintLayout(f, 300, false, '');
        assert.isTrue(onlyHint.hintVisible);
        assert.isTrue(onlyHint.statusBox === null);
    });

    suite.test('整頁渲染：有狀態文字時提示與狀態都在，且不重疊（手機與橫屏）', () => {
        for (const v of [PHONE, LANDSCAPE]) {
            const items = settingsBackupScreen(v.w, v.h, { back: '回標題', canImport: false, status: STATUS }, t).items;
            const boxes = textBoxes(items);
            const hint = boxes.find((b) => b.text === HINT);
            const status = boxes.find((b) => b.text === STATUS);
            assert.isTrue(hint !== undefined);
            assert.isTrue(status !== undefined);
            assert.isFalse(overlaps((hint as { box: UxRect }).box, (status as { box: UxRect }).box));
        }
    });

    return suite;
}
