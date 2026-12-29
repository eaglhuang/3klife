// PROG-2-12718：重新載入時先蓋遮罩、3 秒還在同一頁就當失敗（總PM 12/27 23:20 第 2 件；使用者 12/27 22:31「開草稿並拿掉 45」）
/**
 * 鎖住：
 * - 按下重載就先蓋全螢幕遮罩（擋連點），再觸發重載。
 * - 重載丟例外：立刻顯示「請重新開啟」。
 * - 重載沒丟例外但 3 秒後頁面還在（原生 restart 沒重跑腳本、網頁 reload 被擋）：顯示「請重新開啟」，不停在原畫面。
 * - 重載進行中再按一次不會再觸發。
 * 先寫測試再實作（使用者 2026-12-13 規則）。原生上機另列待驗。
 */
import { TestSuite, assert } from './TestRunner';
import { RELOAD_WATCHDOG_MS, ReloadWatchdog } from '../assets/scripts/core/services/SaveReloadFailPrompt';

function rig(reloadOk: boolean | 'throw') {
    const log: string[] = [];
    let timer: (() => void) | null = null;
    let timerMs = -1;
    const dog = new ReloadWatchdog({
        showBusy: () => log.push('busy'),
        showFail: () => log.push('fail'),
        setTimer: (fn, ms) => { timer = fn; timerMs = ms; },
    });
    const reload = (): boolean => {
        log.push('reload');
        if (reloadOk === 'throw') return false;
        return reloadOk;
    };
    return { log, dog, reload, fire: () => timer?.(), ms: () => timerMs };
}

export function createReloadWatchdogSuite(): TestSuite {
    const suite = new TestSuite('ReloadWatchdog');

    suite.test('先蓋遮罩再重載；重載觸發後排 3 秒檢查', () => {
        const r = rig(true);
        r.dog.run(r.reload);
        assert.equals('busy,reload', r.log.join(','));
        assert.equals(3000, RELOAD_WATCHDOG_MS);
        assert.equals(3000, r.ms());
    });

    suite.test('3 秒後還在同一頁：顯示請重新開啟', () => {
        const r = rig(true);
        r.dog.run(r.reload);
        r.fire();
        assert.equals('busy,reload,fail', r.log.join(','));
    });

    suite.test('重載失敗：立刻顯示請重新開啟，不排檢查', () => {
        const r = rig('throw');
        r.dog.run(r.reload);
        assert.equals('busy,reload,fail', r.log.join(','));
        assert.equals(-1, r.ms());
    });

    suite.test('進行中再按一次不會再觸發', () => {
        const r = rig(true);
        r.dog.run(r.reload);
        r.dog.run(r.reload);
        assert.equals('busy,reload', r.log.join(','));
    });

    return suite;
}
