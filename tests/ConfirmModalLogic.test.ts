/**
 * ConfirmModalLogic.test.ts — 共用確認視窗的純邏輯（PROG-2-12366）
 *
 * 驗證：連點只生效一次（按鈕行為與防重複）、寬度橫直式不超出畫面、
 * 兩鈕並排或上下排、同 key 節點名稱一致。畫面本身由實拍確認。
 */
import { assert, TestSuite } from './TestRunner';
import {
    CONFIRM_PANEL_MAX_WIDTH,
    ConfirmOnce,
    confirmButtonLayout,
    confirmModalNodeName,
    confirmPanelWidth,
} from '../assets/scripts/ui/components/ConfirmModalLogic';

export function createConfirmModalLogicSuite(): TestSuite {
    const suite = new TestSuite('ConfirmModalLogic (共用確認視窗)');

    suite.test('連點只生效一次：第二次以後不執行回呼、回傳 false', () => {
        const once = new ConfirmOnce();
        let calls = 0;
        assert.isTrue(once.run(() => { calls++; }));
        assert.isFalse(once.run(() => { calls++; }));
        assert.isFalse(once.run(() => { calls++; }));
        assert.equals(1, calls);
        assert.isTrue(once.done);
    });

    suite.test('尚未按過時 done 為 false，不會誤擋第一次點擊', () => {
        const once = new ConfirmOnce();
        assert.isFalse(once.done);
    });

    suite.test('面板寬度：橫式收在 560；直式兩側各留 20，寬度不超出畫面', () => {
        assert.equals(CONFIRM_PANEL_MAX_WIDTH, confirmPanelWidth(1280));
        assert.equals(CONFIRM_PANEL_MAX_WIDTH, confirmPanelWidth(1920));
        assert.equals(350, confirmPanelWidth(390));
        assert.equals(390, confirmPanelWidth(430));
        assert.isTrue(confirmPanelWidth(390) <= 390);
    });

    suite.test('畫面寬未知時用上限，不會變成 0 或負數', () => {
        assert.equals(CONFIRM_PANEL_MAX_WIDTH, confirmPanelWidth(0));
        assert.equals(CONFIRM_PANEL_MAX_WIDTH, confirmPanelWidth(Number.NaN));
        assert.isTrue(confirmPanelWidth(10) >= 1);
    });

    suite.test('兩鈕：寬面板並排，窄直式上下排', () => {
        assert.equals('row', confirmButtonLayout(560, 2));
        assert.equals('stack', confirmButtonLayout(350, 2));
        assert.equals('row', confirmButtonLayout(350, 1));
    });

    suite.test('同一個 key 的節點名稱固定，才能偵測是否已開', () => {
        assert.equals('ConfirmModal:academy.frozen', confirmModalNodeName('academy.frozen'));
        assert.equals(confirmModalNodeName('a'), confirmModalNodeName('a'));
        assert.notEquals(confirmModalNodeName('a'), confirmModalNodeName('b'));
    });

    return suite;
}
