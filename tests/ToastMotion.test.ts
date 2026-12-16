/**
 * ToastMotion — Toast 停留與上浮消失參數（doc_ui_0001 §4.1，PROG-2-1894）
 *
 * Unity 對照：像測 DOTween 序列的參數表，不需要場景。
 */
import { assert, TestSuite } from './TestRunner';
import { TOAST_DEFAULT_HOLD_SEC, TOAST_RISE_PX, keepBracketsTogether, toastUnitsPerLine, toastHoldSec, stepToastFx, ToastFx } from '../assets/scripts/core/systems/ToastMotion';

export function createToastMotionSuite(): TestSuite {
    const suite = new TestSuite('ToastMotion (Toast 上浮消失 doc_ui_0001 §4.1)');

    suite.test('未指定時長時停留 2 秒（規格 §4.1）', () => {
        assert.equals(2, TOAST_DEFAULT_HOLD_SEC);
        assert.equals(2, toastHoldSec());
        assert.equals(2, toastHoldSec(NaN));
    });

    suite.test('指定時長照用，但不少於 0.2 秒', () => {
        assert.equals(1.5, toastHoldSec(1.5));
        assert.equals(0.2, toastHoldSec(0));
    });

    suite.test('消失時向上飄', () => {
        assert.isTrue(TOAST_RISE_PX > 0);
    });

    suite.test('括號詞不被換行拆開：【才思出眾】會整個移到下一行行首', () => {
        // 一行 10 格：前面 8 格＋括號詞 6 格放不下 → 括號詞前補換行
        assert.equals('一二三四五六七八\n【才思出眾】', keepBracketsTogether('一二三四五六七八【才思出眾】', 10));
        // 放得下就不動
        assert.equals('一二【才思出眾】', keepBracketsTogether('一二【才思出眾】', 10));
        // 開頭就是括號詞不補換行；括號詞比一行還長時不處理
        assert.equals('【才思出眾】', keepBracketsTogether('【才思出眾】', 10));
        assert.equals('一【超過一行寬度的括號詞】', keepBracketsTogether('一【超過一行寬度的括號詞】', 4));
        // 沒括號、無效寬度原樣回傳；已有換行會重算行首
        assert.equals('甲乙丙', keepBracketsTogether('甲乙丙', 2));
        assert.equals('甲乙丙【丁】', keepBracketsTogether('甲乙丙【丁】', 0));
        assert.equals('甲乙丙\n【丁戊己】', keepBracketsTogether('甲乙丙\n【丁戊己】', 8));
    });

    suite.test('月旦評放榜實句：括號詞不落在行尾或行中被拆', () => {
        const line = '滾滾長江東逝水，且看今歲【月旦評】天下俊彥榜！關羽【才思出眾】、張飛【武勇過人】，皆一時之選也！';
        for (const perLine of [18, 20, 22, 24, 26]) {
            const lines = keepBracketsTogether(line, perLine).split('\n');
            for (const row of lines) {
                const open = (row.match(/【/g) ?? []).length;
                const close = (row.match(/】/g) ?? []).length;
                assert.equals(open, close, `每行括號成對（${perLine}）：${row}`);
            }
        }
    });

    suite.test('每行字數保守少算一格：744 寬、24 字級 → 30，實句括號詞不拆', () => {
        assert.equals(30, toastUnitsPerLine(744, 24, 0));
        assert.equals(0, toastUnitsPerLine(0, 24, 0));
        const line = '滾滾長江東逝水，且看今歲【月旦評】天下俊彥榜！關羽【才思出眾】、張飛【武勇過人】，皆一時之選也！';
        const rows = keepBracketsTogether(line, toastUnitsPerLine(744, 24, 0)).split('\n');
        assert.equals(true, rows.some((r) => r.startsWith('【才思出眾】')), '才思出眾整詞落在行首');
    });

    suite.test('真實時間提示：淡入 150ms、停留、淡出 300ms，走完回 done（PROG-2-11308）', () => {
        let fx: ToastFx = { phase: 'in', startMs: 1000, holdMs: 1000, outMs: 300, fromAlpha: 0 };
        let r = stepToastFx(fx, 1075);
        assert.equals(true, Math.abs(r.alpha - 127.5) < 1, '淡入中途約半透明');
        assert.equals(false, r.done, '淡入未完不結束');
        r = stepToastFx(r.fx, 1150);
        assert.equals(255, Math.round(r.alpha), '淡入完成為不透明');
        assert.equals('hold', r.fx.phase, '淡入完進入停留');
        r = stepToastFx(r.fx, 2000);
        assert.equals('hold', r.fx.phase, '停留未滿 1000ms 仍停留');
        r = stepToastFx(r.fx, 2150);
        assert.equals('out', r.fx.phase, '停留滿後進淡出');
        r = stepToastFx(r.fx, 2300);
        assert.equals(false, r.done, '淡出中途未結束');
        r = stepToastFx(r.fx, 2450);
        assert.equals(true, r.done, '淡出走完即 done');
        assert.equals(0, Math.round(r.alpha), '淡出完透明');
    });

    suite.test('真實時間提示：單次跳很遠也會一次跨過各段（不因幀率累積）', () => {
        const fx: ToastFx = { phase: 'in', startMs: 0, holdMs: 500, outMs: 300, fromAlpha: 0 };
        const r = stepToastFx(fx, 10000);
        assert.equals(true, r.done, '大幅跳時仍可直接結束');
    });

    suite.test('被高層壓下：從目前透明度直接淡出，不重算停留', () => {
        const fx: ToastFx = { phase: 'out', startMs: 0, holdMs: 0, outMs: 120, fromAlpha: 200 };
        const r = stepToastFx(fx, 60);
        assert.equals(100, Math.round(r.alpha), '淡出中途為起始透明度一半');
        assert.equals(true, stepToastFx(fx, 120).done, '淡出時長到即結束');
    });

    return suite;
}
