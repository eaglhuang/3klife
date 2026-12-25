/**
 * UiSelfDrawGuard.test.ts — 自畫底、自建按鈕的偵測規則（PROG-2-12785）。
 */
import { assert, TestSuite } from './TestRunner';

interface Change { file: string; id: string; was: number; now: number }
interface Guard {
    scanSource(source: string): Record<string, number>;
    compare(current: Record<string, Record<string, number>>, base: Record<string, Record<string, number>>): { added: Change[]; reduced: Change[] };
}

export function createUiSelfDrawGuardSuite(): TestSuite {
    const suite = new TestSuite('UI 自畫底與自建按鈕偵測');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const guard = require('../tools_node/check-ui-selfdraw') as Guard;

    suite.test('各代號都抓得到', () => {
        const found = guard.scanSource([
            'g.roundRect(0, 0, 1, 1, 2); g.rect(0, 0, 1, 1); g.fill();',
            'n.addComponent(SolidBackground); n.addComponent(Button); n.addComponent(BlockInputEvents);',
            'n.on(Node.EventType.TOUCH_END, f); n.on(Button.EventType.CLICK, f);',
            "label.string = '確定';",
        ].join('\n'));
        assert.equals('{"B1":1,"B2":1,"B3":1,"K1":1,"K2":2,"P1":1,"C1":1}', JSON.stringify(found));
    });

    suite.test('只描邊、註解、翻譯鍵不算', () => {
        const found = guard.scanSource([
            'g.roundRect(0, 0, 1, 1, 2); g.stroke();',
            '// n.addComponent(Button)',
            "/* label.string = '確定' */",
            "label.string = t('ui.ok', '確定');",
        ].join('\n'));
        assert.equals('{}', JSON.stringify(found));
    });

    suite.test('新檔與增加算新增，減少不算', () => {
        const { added, reduced } = guard.compare({ a: { K1: 2 }, b: { B1: 1 } }, { a: { K1: 1, K2: 3 } });
        assert.equals('a K1,b B1', added.map((x) => `${x.file} ${x.id}`).join());
        assert.equals('a K2', reduced.map((x) => `${x.file} ${x.id}`).join());
    });

    return suite;
}
