/**
 * RedLetterUiModel — 紅顏往來 B 段畫面純模型測試
 * 涵蓋：功能旗標預設關閉、信封摺疊狀態、信箱列排序與未讀、寫法選項 2～3 個與寄出條件。
 */
import { assert, TestSuite } from './TestRunner';
import {
    canSend,
    composeOptionsFor,
    envelopeStateFor,
    isRedLetterUiEnabled,
    mailboxRows,
    paperStyleFor,
    RED_LETTER_BG_SIZE_MODE,
    RED_LETTER_UI_ENABLED,
    setRedLetterUiEnabledForTest,
    showsRedDot,
} from '../assets/scripts/ui/life/RedLetterUiModel';
import type { RedLetterBox } from '../assets/scripts/core/systems/RedLetterLogic';

export function createRedLetterUiModelSuite(): TestSuite {
    const suite = new TestSuite('RedLetterUiModel');

    suite.test('旗標預設關閉，入口不出現', () => {
        assert.isFalse(RED_LETTER_UI_ENABLED, '預設 false');
        setRedLetterUiEnabledForTest(null);
        assert.isFalse(isRedLetterUiEnabled(), '未覆寫時為 false');
    });

    suite.test('測試覆寫旗標可開可還原', () => {
        setRedLetterUiEnabledForTest(true);
        assert.isTrue(isRedLetterUiEnabled(), '覆寫為 true');
        setRedLetterUiEnabledForTest(null);
        assert.isFalse(isRedLetterUiEnabled(), '還原後為 false');
    });

    suite.test('她的信淡粉絲綢、我的回信米白；底圖固定可拉伸', () => {
        assert.isTrue(paperStyleFor('her').silk, '她的信為絲綢');
        assert.isFalse(paperStyleFor('mine').silk, '我的回信不是絲綢');
        assert.isTrue(paperStyleFor('her').fill !== paperStyleFor('mine').fill, '兩種箋底色不同');
        assert.equals('SLICED', RED_LETTER_BG_SIZE_MODE, '拉伸模式為 SLICED');
    });

    suite.test('新信預設摺好，點開後記為 opened', () => {
        assert.equals('folded', envelopeStateFor(3, new Set<number>()), '未開過為 folded');
        assert.equals('opened', envelopeStateFor(3, new Set<number>([3])), '開過為 opened');
        assert.equals('folded', envelopeStateFor(4, new Set<number>([3])), '別封不受影響');
    });

    suite.test('信箱列：有未讀排前，依 personId 排序，紅點跟未讀數', () => {
        const box = (seqs: number[]): RedLetterBox => ({ count: seqs.length, letters: seqs.map((seq) => ({ seq })) });
        const boxes: Record<string, RedLetterBox> = {
            'gen-b': box([1, 2]),
            'gen-a': box([1]),
            'gen-c': box([1, 2, 3]),
        };
        const rows = mailboxRows(boxes, { 'gen-c': 3, 'gen-a': 1 });
        assert.equals('gen-b', rows[0].personId, '未讀最多者（gen-b 兩封未讀）排第一');
        assert.equals(2, rows[0].unread, 'gen-b 未讀 2');
        assert.equals('gen-a', rows[1].personId, '無未讀者依 personId');
        assert.equals(0, rows[1].unread, 'gen-a 已讀到 1，無未讀');
        assert.isFalse(showsRedDot(rows[1]), '無未讀不顯示紅點');
        assert.isTrue(showsRedDot(rows[0]), '有未讀顯示紅點');
    });

    suite.test('寫法選項 2～3 個；超過截到 3；不足 2 不可寄', () => {
        const ok = composeOptionsFor(['a', 'b']);
        assert.isTrue(ok.ok, '2 個合格');
        const many = composeOptionsFor(['a', 'b', 'c', 'd']);
        assert.equals(3, many.options.length, '超過截到 3');
        const few = composeOptionsFor(['a']);
        assert.isFalse(few.ok, '1 個不合格');
    });

    suite.test('寄出條件：需已選寫法且寫法數量合格', () => {
        const ok = composeOptionsFor(['a', 'b']);
        assert.isFalse(canSend(ok, null), '未選不可寄');
        assert.isTrue(canSend(ok, 1), '選了可寄');
        assert.isFalse(canSend(ok, 2), '索引超出不可寄');
        assert.isFalse(canSend(composeOptionsFor(['a']), 0), '數量不合格不可寄');
    });

    return suite;
}
