/**
 * PerfHudFormat 純邏輯測試（效能觀察 HUD，派工 perf-hud-v65）
 *
 * 驗證：換場歸零的最高值、進場基準的 +／− 增減、無 JS 記憶體時不顯示 JS 段、
 * 取值失敗顯示「—」、重載次數只在大於 1 時顯示、開關網址解析、sessionStorage 載入次數計算。
 */
import { assert, TestSuite } from './TestRunner';
import {
    PerfPeak,
    bytesToMb,
    deltaSinceEntryMb,
    formatBattleCountLine,
    formatDrawLine,
    formatMemLine,
    formatReloadLine,
    nextLoadCount,
    perfHudEnabled,
    signedMb,
    totalMemBytes,
} from '../assets/scripts/core/dev/PerfHudFormat';

const MB = 1024 * 1024;

export function createPerfHudFormatSuite(): TestSuite {
    const suite = new TestSuite('PerfHudFormat (效能觀察 HUD 純邏輯)');

    suite.test('第 1 行：繪製、最高、fps 組字正確', () => {
        assert.equals('繪製 212 最高 340 ｜ 28 fps', formatDrawLine(212, 340, 28));
    });

    suite.test('最高值：只升不降，換場 reset 後歸零', () => {
        const p = new PerfPeak();
        assert.equals(100, p.feed(100));
        assert.equals(100, p.feed(40));
        assert.equals(340, p.feed(340));
        p.reset();
        assert.equals(0, p.value);
        assert.equals(50, p.feed(50));
    });

    suite.test('最高值：非有限數不影響最高', () => {
        const p = new PerfPeak();
        p.feed(10);
        assert.equals(10, p.feed(NaN));
    });

    suite.test('進場後增減：+2、−1、0 與基準為 NaN 時顯示「—」', () => {
        assert.equals(2, deltaSinceEntryMb(10 * MB, 12 * MB));
        assert.equals(-1, deltaSinceEntryMb(10 * MB, 9 * MB));
        assert.equals(0, deltaSinceEntryMb(10 * MB, 10 * MB));
        assert.isTrue(Number.isNaN(deltaSinceEntryMb(NaN, 10 * MB)));
        assert.equals('+2', signedMb(2));
        assert.equals('−1', signedMb(-1));
        assert.equals('0', signedMb(0));
        assert.equals('—', signedMb(NaN));
    });

    suite.test('貼圖＋緩衝合計並換成 MB 整數', () => {
        assert.equals(25 * MB + 3 * MB, totalMemBytes(25 * MB, 3 * MB));
        assert.equals(25, bytesToMb(25 * MB));
    });

    suite.test('第 2 行：沒有 JS 記憶體時不加 JS 段（不顯示 0）', () => {
        const line = formatMemLine(25 * MB, 3 * MB, 2, null);
        assert.equals('貼圖 25MB 緩衝 3MB ｜ 進場後 +2MB', line);
        assert.isFalse(line.includes('JS'));
    });

    suite.test('第 2 行：有 JS 記憶體時加上「JS 80MB」', () => {
        assert.equals('貼圖 25MB 緩衝 3MB ｜ 進場後 −1MB ｜ JS 80MB', formatMemLine(25 * MB, 3 * MB, -1, 80 * MB));
    });

    suite.test('取值失敗顯示「—」而不是 NaN 或 0', () => {
        assert.equals('繪製 — 最高 — ｜ — fps', formatDrawLine(NaN, NaN, NaN));
        const mem = formatMemLine(NaN, NaN, NaN, null);
        assert.isFalse(mem.includes('NaN'));
        assert.equals('貼圖 —MB 緩衝 —MB ｜ 進場後 —MB', mem);
    });

    suite.test('場次：「第 3 場」', () => {
        assert.equals('第 3 場', formatBattleCountLine(3));
    });

    suite.test('重載：載入次數大於 1 才顯示「重載 2 次」', () => {
        assert.isTrue(formatReloadLine(1) === null);
        assert.equals('重載 2 次', formatReloadLine(2) as string);
        assert.isTrue(formatReloadLine(NaN) === null);
    });

    suite.test('sessionStorage 載入次數：第一次為 1，之後遞增，壞值當 0', () => {
        assert.equals(1, nextLoadCount(null));
        assert.equals(1, nextLoadCount(undefined));
        assert.equals(2, nextLoadCount('1'));
        assert.equals(3, nextLoadCount('2'));
        assert.equals(1, nextLoadCount('abc'));
        assert.equals(1, nextLoadCount('-5'));
    });

    suite.test('開關：?perf=0 關、?perf=1 開、沒參數用預設、非網頁環境關', () => {
        assert.isFalse(perfHudEnabled('?perf=0', true));
        assert.isTrue(perfHudEnabled('?perf=1', false));
        assert.isTrue(perfHudEnabled('?x=1&perf=1', false));
        assert.isTrue(perfHudEnabled('', true));
        assert.isFalse(perfHudEnabled('', false));
        assert.isFalse(perfHudEnabled(undefined, true));
        assert.isFalse(perfHudEnabled(null, true));
    });

    return suite;
}
