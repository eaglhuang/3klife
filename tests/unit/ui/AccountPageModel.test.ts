/** 帳號頁純邏輯：綁定文字、獎勵文字、解除規則、第一年提醒、忘記密碼與名帖文字（PROG-2-12787） */
import { assert, TestSuite } from '../../TestRunner';
import {
    ACCOUNT_PAGE_ENABLED, FIRST_YEAR_REMINDER, FORGOT_PASSWORD_NOTE, NAMECARD_SAVE_BUTTON, NAMECARD_SMALL_TEXT,
    afterCodeSetRoute, bindStateText, rewardText, shouldShowFirstYearReminder, unbindLeavesNoRecovery,
    unbindNeedsSecondConfirm,
} from '../../../assets/scripts/ui/core/AccountPageModel';

export function createAccountPageModelSuite(): TestSuite {
    const suite = new TestSuite('AccountPageModel (帳號頁純邏輯)');

    suite.test('開關預設關閉', () => {
        assert.equals(false, ACCOUNT_PAGE_ENABLED);
    });

    suite.test('bindStateText：unbound → 「未設定」，bound → 「已設定」', () => {
        assert.equals('未設定', bindStateText('unbound'));
        assert.equals('已設定', bindStateText('bound'));
    });

    suite.test('rewardText：false → 「待定」，true → 「已領取」', () => {
        assert.equals('待定', rewardText(false));
        assert.equals('已領取', rewardText(true));
    });

    suite.test('解除綁定需二次確認', () => {
        assert.equals(true, unbindNeedsSecondConfirm());
    });

    suite.test('unbindLeavesNoRecovery：三者皆未綁定 → true', () => {
        assert.equals(true, unbindLeavesNoRecovery({ code: false, apple: false, google: false }));
    });

    suite.test('unbindLeavesNoRecovery：只剩 apple 已綁 → false', () => {
        assert.equals(false, unbindLeavesNoRecovery({ code: false, apple: true, google: false }));
    });

    suite.test('unbindLeavesNoRecovery：code 已綁 → false', () => {
        assert.equals(false, unbindLeavesNoRecovery({ code: true, apple: false, google: false }));
    });

    suite.test('unbindLeavesNoRecovery：google 已綁 → false', () => {
        assert.equals(false, unbindLeavesNoRecovery({ code: false, apple: false, google: true }));
    });

    suite.test('第一年提醒文字完全相符', () => {
        assert.equals('把進度保護好', FIRST_YEAR_REMINDER.title);
        assert.equals('設定引繼碼，換手機或不小心刪掉遊戲，都能接回進度。', FIRST_YEAR_REMINDER.body);
        assert.equals('現在設定', FIRST_YEAR_REMINDER.buttonPrimary);
        assert.equals('之後再說', FIRST_YEAR_REMINDER.buttonLater);
    });

    suite.test('shouldShowFirstYearReminder：第一年且未顯示過 → true', () => {
        assert.equals(true, shouldShowFirstYearReminder(false, 1));
    });

    suite.test('shouldShowFirstYearReminder：已顯示過 → false', () => {
        assert.equals(false, shouldShowFirstYearReminder(true, 1));
    });

    suite.test('shouldShowFirstYearReminder：第二年 → false', () => {
        assert.equals(false, shouldShowFirstYearReminder(false, 2));
    });

    suite.test('忘記密碼說明文字', () => {
        assert.equals('忘記密碼只能在仍登入的手機上重設。', FORGOT_PASSWORD_NOTE);
    });

    suite.test('名帖文字：小字「不要傳給別人」，按鈕「存到相簿」', () => {
        assert.equals('不要傳給別人', NAMECARD_SMALL_TEXT);
        assert.equals('存到相簿', NAMECARD_SAVE_BUTTON);
    });

    suite.test('設定引繼碼成功後導向 namecard', () => {
        assert.equals('namecard', afterCodeSetRoute());
    });

    return suite;
}
