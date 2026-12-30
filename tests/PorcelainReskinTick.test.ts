/**
 * PorcelainReskinTick — 白瓷換皮的 0.5 秒重掛（issue 5484）
 * 鎖住：只在白名單 screenId 開著、節點仍有效時累計；非白名單／停用／銷毀即停且歸零不累計；
 * 每輪只在黃字被寫回時才寫色，第二輪零寫入。
 */
import { assert, TestSuite } from './TestRunner';
import {
    RESKIN_TICK_SECONDS, reskinLabelNeedsInk, reskinTickStep, hexToRgb,
} from '../assets/scripts/ui/core/MaterialPlateLogic';

export function createPorcelainReskinTickSuite(): TestSuite {
    const suite = new TestSuite('PorcelainReskinTick (0.5 秒重掛，issue 5484)');

    suite.test('重掛間隔為 0.5 秒', () => {
        assert.equals(0.5, RESKIN_TICK_SECONDS);
    });

    suite.test('白名單頁每累計 0.5 秒觸發一輪，觸發後歸零', () => {
        const s = { clock: 0 };
        const fires: number[] = [];
        for (let i = 0; i < 12; i++) if (reskinTickStep(s, 0.1, 'oath-hall-screen', true)) fires.push(i);
        assert.equals(2, fires.length, `12 幀 0.1 秒應觸發 2 次，實際 ${fires.length}`);
        assert.equals(0, fires[0] - 4, '第 5 幀（0.5 秒）觸發');
    });

    suite.test('非白名單 screen 不累計、不觸發（連跑 10 秒）', () => {
        const s = { clock: 0 };
        let fires = 0;
        for (let i = 0; i < 100; i++) if (reskinTickStep(s, 0.1, 'season-pass-screen', true)) fires++;
        assert.equals(0, fires);
        assert.equals(0, s.clock, '非白名單不得累計時間');
    });

    suite.test('沒有 screenId（頁面關閉）即停、歸零，重開不沿用舊時間', () => {
        const s = { clock: 0 };
        reskinTickStep(s, 0.4, 'job-change-screen', true);
        assert.isTrue(s.clock > 0.39, '累計中');
        assert.isFalse(reskinTickStep(s, 0.4, null, true), '關閉後不觸發');
        assert.equals(0, s.clock, '關閉即歸零');
        assert.isFalse(reskinTickStep(s, 0.4, 'job-change-screen', true), '重開後從零起算');
    });

    suite.test('節點停用或銷毀（alive=false）即停且歸零', () => {
        const s = { clock: 0 };
        reskinTickStep(s, 0.4, 'relation-graph-screen', true);
        assert.isFalse(reskinTickStep(s, 5, 'relation-graph-screen', false), '節點失效不觸發');
        assert.equals(0, s.clock, '失效時不累計');
    });

    suite.test('連跑兩輪：第二輪零寫入（黃字只在被寫回時才改）', () => {
        const gold = hexToRgb('#E8C060');
        const ink = hexToRgb('#3A2A1A');
        let color = { ...gold };
        const round = (): number => {
            if (!reskinLabelNeedsInk(color, ink)) return 0;
            color = { ...ink };
            return 1;
        };
        assert.equals(1, round(), '第一輪寫入一次');
        assert.equals(0, round(), '第二輪不寫');
        // 列表重繪把黃字寫回後，下一輪才寫一次
        color = { ...gold };
        assert.equals(1, round(), '被寫回黃字後再寫一次');
        assert.equals(0, round(), '再下一輪零寫入');
    });

    suite.test('非黃字或沒有字色可用時不寫', () => {
        const ink = hexToRgb('#3A2A1A');
        assert.isFalse(reskinLabelNeedsInk(hexToRgb('#FFFFFF'), ink), '白字不換');
        assert.isFalse(reskinLabelNeedsInk(hexToRgb('#E8C060'), null), '沒有底板字色不換');
    });

    return suite;
}
