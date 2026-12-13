/**
 * AcademyTacticReplaceView — 戰法格滿換法畫面（畫面內容、回呼、文字規範）
 *
 * 涵蓋：新戰法在上、目前戰法逐列列出、點選只回呼一次 onResolve(id)、放棄回呼 onResolve(null)、
 * 不在清單內的 id 不回呼、回呼後不再接受選擇、後備字無「AI」「系統」字樣。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_TACTIC_REPLACE_FALLBACK_ZH_TW,
    ACADEMY_TACTIC_REPLACE_KEYS,
    ACADEMY_TACTIC_REPLACE_MAX_ROWS,
    academyTacticReplaceView,
    createAcademyTacticReplaceController,
    type AcademyTacticReplacePending,
} from '../assets/scripts/ui/core/AcademyTacticReplaceView';

const identity = (key: string): string => key;

function pendingOf(currentCount: number): AcademyTacticReplacePending {
    const current = Array.from({ length: currentCount }, (_, i) => ({
        id: `tactic_${i + 1}`,
        nameKey: `ui.academy.tactic.name.tactic_${i + 1}`,
    }));
    return {
        candidate: { id: 'tactic_new', nameKey: 'ui.academy.tactic.name.tactic_new' },
        current,
    };
}

export function createAcademyTacticReplaceViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyTacticReplaceView (戰法格滿換法畫面)');

    suite.test('畫面：上方是新戰法名，下方逐列列出目前戰法，列數與清單一致', () => {
        const pending = pendingOf(3);
        const view = academyTacticReplaceView(pending, identity);
        assert.equals('ui.academy.tactic.name.tactic_new', view.texts.tacticReplaceNewName, '新戰法名');
        assert.equals('ui.academy.tactic.name.tactic_1', view.texts.tacticReplaceItemName0, '第一列');
        assert.equals('ui.academy.tactic.name.tactic_3', view.texts.tacticReplaceItemName2, '第三列');
        assert.equals(true, view.actives.tacticReplaceItem2, '第三列顯示');
        assert.equals(false, view.actives.tacticReplaceItem3, '超出清單的列不顯示');
        assert.equals(true, view.enabled.tacticReplaceGiveUp, '放棄鈕可按');
    });

    suite.test('畫面：有語系時用語系文字；沒有語系時用繁中後備字', () => {
        const pending = pendingOf(1);
        const fallback = academyTacticReplaceView(pending, identity);
        assert.equals('戰法已滿，要換掉哪一個？', fallback.texts.tacticReplaceTitle, '標題後備字');
        assert.equals('放棄', fallback.texts.tacticReplaceGiveUpLabel, '放棄後備字');
        const localized = academyTacticReplaceView(pending, (key) =>
            key === ACADEMY_TACTIC_REPLACE_KEYS.giveUp ? 'Give up' : key,
        );
        assert.equals('Give up', localized.texts.tacticReplaceGiveUpLabel, '語系文字優先');
    });

    suite.test('列數上限：超過版面格數的戰法不列出，不會丟錯', () => {
        const view = academyTacticReplaceView(pendingOf(ACADEMY_TACTIC_REPLACE_MAX_ROWS + 2), identity);
        assert.equals(true, view.actives[`tacticReplaceItem${ACADEMY_TACTIC_REPLACE_MAX_ROWS - 1}`], '最後一格顯示');
        assert.equals(undefined, view.actives[`tacticReplaceItem${ACADEMY_TACTIC_REPLACE_MAX_ROWS}`], '上限外不產生節點');
    });

    suite.test('點選一個戰法：只回呼一次 onResolve(該戰法 id)，回傳 true', () => {
        const calls: (string | null)[] = [];
        const ctrl = createAcademyTacticReplaceController(pendingOf(3), (id) => calls.push(id));
        assert.isTrue(ctrl.pick('tactic_2'), '點選成功');
        assert.equals('tactic_2', calls[0] ?? '', '回呼的戰法 id');
        assert.equals(1, calls.length, '只回呼一次');
        assert.isTrue(ctrl.resolved, '已定案');
    });

    suite.test('放棄：回呼 onResolve(null)，回傳 true', () => {
        const calls: (string | null)[] = [];
        const ctrl = createAcademyTacticReplaceController(pendingOf(3), (id) => calls.push(id));
        assert.isTrue(ctrl.giveUp(), '放棄成功');
        assert.equals(1, calls.length, '回呼一次');
        assert.isTrue(calls[0] === null, '回呼值為 null');
    });

    suite.test('不在清單內的 id：不回呼、回傳 false，之後仍可選', () => {
        const calls: (string | null)[] = [];
        const ctrl = createAcademyTacticReplaceController(pendingOf(2), (id) => calls.push(id));
        assert.isTrue(!ctrl.pick('tactic_new'), '新戰法本身不能換掉自己');
        assert.isTrue(!ctrl.pick('no_such_tactic'), '不存在的 id 不接受');
        assert.equals(0, calls.length, '沒有回呼');
        assert.isTrue(!ctrl.resolved, '尚未定案');
        assert.isTrue(ctrl.pick('tactic_1'), '之後合法選擇仍可成立');
        assert.equals(1, calls.length, '合法選擇後回呼一次');
    });

    suite.test('定案後不再接受選擇：再點或再放棄都不回呼', () => {
        const calls: (string | null)[] = [];
        const ctrl = createAcademyTacticReplaceController(pendingOf(2), (id) => calls.push(id));
        ctrl.pick('tactic_1');
        assert.isTrue(!ctrl.pick('tactic_2'), '第二次點選無效');
        assert.isTrue(!ctrl.giveUp(), '定案後放棄無效');
        assert.equals(1, calls.length, '總共只回呼一次');
        assert.equals('tactic_1', calls[0] ?? '', '保留第一次的結果');
    });

    suite.test('不修改傳入的待決資料', () => {
        const pending = pendingOf(2);
        const before = JSON.stringify(pending);
        academyTacticReplaceView(pending, identity);
        createAcademyTacticReplaceController(pending, () => undefined).pick('tactic_1');
        assert.equals(before, JSON.stringify(pending), '待決資料未被改動');
    });

    suite.test('邊界：目前沒有戰法（空清單）時無列可選，只能放棄', () => {
        const pending = pendingOf(0);
        const view = academyTacticReplaceView(pending, identity);
        assert.equals(false, view.actives.tacticReplaceItem0, '沒有任何列顯示');
        const calls: (string | null)[] = [];
        const ctrl = createAcademyTacticReplaceController(pending, (id) => calls.push(id));
        assert.isTrue(!ctrl.pick('tactic_1'), '空清單點任何 id 都無效');
        assert.equals(0, calls.length, '無回呼');
        assert.isTrue(ctrl.giveUp(), '放棄仍可成立');
        assert.equals(1, calls.length, '放棄回呼一次');
        assert.isTrue(calls[0] === null, '回呼為 null');
    });

    suite.test('邊界：剛好滿格（列數等於上限）時每一列都顯示，最後一列可選', () => {
        const pending = pendingOf(ACADEMY_TACTIC_REPLACE_MAX_ROWS);
        const view = academyTacticReplaceView(pending, identity);
        for (let i = 0; i < ACADEMY_TACTIC_REPLACE_MAX_ROWS; i++) {
            assert.equals(true, view.actives[`tacticReplaceItem${i}`], `第 ${i} 列顯示`);
        }
        const calls: (string | null)[] = [];
        const ctrl = createAcademyTacticReplaceController(pending, (id) => calls.push(id));
        assert.isTrue(ctrl.pick(`tactic_${ACADEMY_TACTIC_REPLACE_MAX_ROWS}`), '最後一列可選');
        assert.equals(`tactic_${ACADEMY_TACTIC_REPLACE_MAX_ROWS}`, calls[0] ?? '', '回呼最後一列');
    });

    suite.test('邊界：文字超長時原樣帶入畫面，不丟錯、不截斷資料', () => {
        const longKey = `ui.academy.tactic.name.${'x'.repeat(400)}`;
        const pending: AcademyTacticReplacePending = {
            candidate: { id: 'tactic_new', nameKey: longKey },
            current: [{ id: 'tactic_1', nameKey: longKey }],
        };
        const longText = 'Z'.repeat(400);
        const view = academyTacticReplaceView(pending, (key) => (key === longKey ? longText : key));
        assert.equals(longText, view.texts.tacticReplaceNewName, '新戰法超長名稱完整');
        assert.equals(longText, view.texts.tacticReplaceItemName0, '目前戰法超長名稱完整');
    });

    suite.test('連點兩次：第一次定案後，第二次點選與放棄都無效且不再回呼', () => {
        const calls: (string | null)[] = [];
        const ctrl = createAcademyTacticReplaceController(pendingOf(2), (id) => calls.push(id));
        assert.isTrue(ctrl.pick('tactic_2'), '第一次成立');
        assert.isTrue(!ctrl.pick('tactic_2'), '第二次同一列無效');
        assert.isTrue(!ctrl.giveUp(), '之後放棄也無效');
        assert.equals(1, calls.length, '總共只回呼一次');
    });

    suite.test('文字規範：後備字與版面文字不出現「AI」「系統」', () => {
        for (const value of Object.values(ACADEMY_TACTIC_REPLACE_FALLBACK_ZH_TW)) {
            assert.isTrue(!/AI|系統/.test(value), `後備字不得含 AI／系統：${value}`);
        }
    });

    suite.test('後備字表涵蓋所有語系鍵', () => {
        for (const key of Object.values(ACADEMY_TACTIC_REPLACE_KEYS)) {
            assert.isTrue(ACADEMY_TACTIC_REPLACE_FALLBACK_ZH_TW[key] !== undefined, `缺後備字：${key}`);
        }
    });

    suite.test('i18n 鍵四語系都有定義（zh-TW／zh-CN／en／ja）', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const path = require('path') as typeof import('path');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const file = path.resolve(__dirname, '../assets/resources/i18n', `${lang}.json`);
            const table = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
            for (const key of Object.values(ACADEMY_TACTIC_REPLACE_KEYS)) {
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${lang} 缺鍵：${key}`);
            }
        }
    });

    return suite;
}
