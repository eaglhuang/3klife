/**
 * DailyJadeNoticePolicy — 每日靈玉入帳後要不要另跳「每日靈玉」領獎畫面
 *
 * 鎖住：出巡來源（origin === 'outing'）不另跳（出巡領獎畫面已列這筆靈玉）；
 * 登入來源與沒帶 origin 的舊 payload 照舊跳。
 */
import { assert, TestSuite } from './TestRunner';
import { shouldShowDailyJadeNotice } from '../assets/scripts/core/reward/DailyJadeNoticePolicy';

export function createDailyJadeNoticePolicySuite(): TestSuite {
    const suite = new TestSuite('DailyJadeNoticePolicy (每日靈玉領獎畫面判斷)');

    suite.test('出巡來源不另跳每日靈玉領獎畫面', () => {
        assert.equals(false, shouldShowDailyJadeNotice({ origin: 'outing' }));
    });

    suite.test('登入來源照舊跳', () => {
        assert.equals(true, shouldShowDailyJadeNotice({ origin: 'login' }));
    });

    suite.test('沒帶 origin 的舊 payload 照舊跳', () => {
        assert.equals(true, shouldShowDailyJadeNotice({}));
    });

    return suite;
}
