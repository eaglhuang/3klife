/**
 * run-report-guard.ts — run-cli 假綠防護（PROG-2-11295）
 *
 * node 在兩種情況會以 0 結束卻沒印出總報告，CI 因此判綠：
 *   1. 測試或被載入的模組中途呼叫 process.exit(0)
 *   2. 測試等待永遠不會完成的 Promise，事件迴圈清空後行程直接結束
 * 啟用後，只要結束前沒有呼叫回傳的 markReportDone()，退出碼一律非 0。
 *
 * 本檔需能單獨轉譯執行（RunReportGuard.test.ts 在子行程裡驗證），不可加 import。
 */
export function installReportGuard(): () => void {
    let reportDone = false;
    process.on('exit', () => {
        if (reportDone) return;
        // exit 事件裡只能用同步寫入，否則管線上的訊息會遺失
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        (require('fs') as typeof import('fs')).writeSync(2,
            '\n[run-cli] 沒有走到總報告就結束（中途 process.exit，或有測試的 Promise 永遠沒完成）。視為失敗。\n');
        if (!process.exitCode) process.exitCode = 1;
    });
    return () => { reportDone = true; };
}
