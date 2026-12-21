// @spec-source → Issue #4849；PROG-2-12601 勝利結算「戰報（首功、勝因）」按了沒反應
/**
 * VictoryReportFold.test.ts — 勝利結算戰報折疊區（純邏輯）與接線守衛。
 *
 * 鎖住：
 * - 戰報文字由結算窗的戰報重點列組成（首功、最強技能、勝因），每列一行「欄名：內容」；沒有列回 null。
 * - 打開時戰報區浮在折疊列上方，高度依行數、不低於一行、不高於上限。
 * - 元件把戰報文字寫進 reportText，並在沒有戰報時藏起折疊鈕（避免按了沒反應）。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { planVictoryReportPanel, victoryReportText } from '../assets/scripts/ui/components/VictoryResultPresenter';

const ROOT = join(__dirname, '..');
const read = (...p: string[]): string => readFileSync(join(ROOT, ...p), 'utf-8');

export function createVictoryReportFoldSuite(): TestSuite {
    const suite = new TestSuite('VictoryReportFold (勝利戰報折疊區)');

    suite.test('戰報文字：每列一行「欄名：內容」，沒有欄名的敘述句原樣', () => {
        const text = victoryReportText([
            { key: '首功', value: '關羽　造成 820 傷害' },
            { key: '勝因', value: '我方輸出 1200、只承受 300，火力壓過敵軍' },
            { key: '', value: '援軍及時趕到' },
        ]);
        assert.equals('首功：關羽　造成 820 傷害\n勝因：我方輸出 1200、只承受 300，火力壓過敵軍\n援軍及時趕到', text);
    });

    suite.test('戰報文字：沒有列或內容全空回 null（折疊鈕要藏起來）', () => {
        assert.equals(null, victoryReportText(null));
        assert.equals(null, victoryReportText([]));
        assert.equals(null, victoryReportText([{ key: '首功', value: '' }]));
    });

    suite.test('浮層：高度依行數加上下留白，底邊貼齊折疊列上緣', () => {
        const p = planVictoryReportPanel({ lines: 3, lineHeight: 30, padding: 12, foldTopY: 100, maxHeight: 400 });
        assert.equals(3 * 30 + 12 * 2, p.height);
        assert.equals(100 + p.height / 2, p.centerY);
    });

    suite.test('浮層：至少一行、不超過上限', () => {
        assert.equals(30 + 24, planVictoryReportPanel({ lines: 0, lineHeight: 30, padding: 12, foldTopY: 0, maxHeight: 400 }).height);
        assert.equals(200, planVictoryReportPanel({ lines: 40, lineHeight: 30, padding: 12, foldTopY: 0, maxHeight: 200 }).height);
    });

    suite.test('接線：元件寫入 reportText、沒有戰報時藏起折疊鈕；結算窗把戰報重點交給勝利版面', () => {
        const comp = read('assets', 'scripts', 'ui', 'components', 'VictoryResultComposite.ts');
        assert.isTrue(comp.includes('setReportText('), '勝利版面要有 setReportText');
        assert.isTrue(comp.includes("'reportText'"), '要寫入 reportText 標籤');
        assert.isTrue(comp.includes("_setActive('btnReportToggle'"), '沒有戰報時要藏起折疊鈕');
        const popup = read('assets', 'scripts', 'ui', 'components', 'ResultPopupComposite.ts');
        assert.isTrue(/setReportText\(victoryReportText\(this\._highlights\)\)/.test(popup), '結算窗要把戰報重點交給勝利版面');
    });

    return suite;
}
