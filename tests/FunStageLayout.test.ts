/**
 * FunStageLayout.test.ts — 台詞對話框位置（PROG-2-12387）：半身像靠左不壓字、直橫式都在畫面內、立繪裁上半身
 */
import { BUST_ASPECT, fitBottom, funStageLayout, portraitUpperRect, type StageBox } from '../assets/scripts/ui/fun/FunStageLayout';
import { assert, TestSuite } from './TestRunner';

const SCREENS: Array<[string, number, number]> = [['橫式 1920x1080', 1920, 1080], ['手機橫式', 2338, 1080], ['直式 1080x1920', 1080, 1920], ['長直式', 1080, 2337]];
const left = (b: StageBox): number => b.x - b.w / 2;
const right = (b: StageBox): number => b.x + b.w / 2;
const bottom = (b: StageBox): number => b.y - b.h / 2;
const top = (b: StageBox): number => b.y + b.h / 2;

export function createFunStageLayoutSuite(): TestSuite {
    const suite = new TestSuite('FunStageLayout');

    suite.test('半身像在框內左側：底部貼齊框下緣、頭肩高出框上緣、不壓到文字', () => {
        for (const [name, W, H] of SCREENS) {
            for (const mode of ['modal', 'light'] as const) {
                const L = funStageLayout(W, H, mode, 1);
                assert.isTrue(Math.abs(bottom(L.bust) - bottom(L.panel)) < 1, `${name} 底部對齊`);
                assert.isTrue(top(L.bust) > top(L.panel), `${name} 高出框`);
                assert.isTrue(right(L.bust) <= L.textLeft, `${name} 不壓字`);
                assert.isTrue(L.bust.x < 0, `${name} 在左側`);
                assert.isTrue(L.textRight - L.textLeft >= L.font * 11, `${name} 一行至少 11 個字`);
            }
        }
    });

    suite.test('框、半身像、小頭像都在畫面內', () => {
        for (const [name, W, H] of SCREENS) {
            for (const mode of ['modal', 'light'] as const) {
                const L = funStageLayout(W, H, mode, 5);
                for (const box of [L.panel, L.bust, ...L.guests]) {
                    assert.isTrue(left(box) >= -W / 2 && right(box) <= W / 2 && bottom(box) >= -H / 2 && top(box) <= H / 2, `${name} ${mode} 超出畫面`);
                }
            }
        }
    });

    suite.test('名字、台詞、心想、底列加起來塞得進框', () => {
        for (const [name, W, H] of SCREENS) {
            const L = funStageLayout(W, H, 'modal', 1);
            const used = L.font * (1.45 + 1.3 * L.textLines + 0.1 + 0.82 * 1.3 * 2 + 1) + L.pad * 1.6;
            assert.isTrue(used <= L.panel.h, `${name} 需要 ${Math.round(used)}，框高 ${L.panel.h}`);
        }
    });

    suite.test('滿月酒多位賓客：小頭像互不重疊，也不碰半身像與對話框；單人沒有小頭像', () => {
        for (const [name, W, H] of SCREENS) {
            const L = funStageLayout(W, H, 'modal', 5);
            assert.equals(5, L.guests.length);
            L.guests.forEach((g, i) => {
                assert.isTrue(left(g) >= right(L.bust), `${name} 碰到半身像`);
                assert.isTrue(bottom(g) >= top(L.panel), `${name} 碰到框`);
                if (i > 0) assert.isTrue(left(g) >= right(L.guests[i - 1]), `${name} 頭像重疊`);
            });
            assert.equals(0, funStageLayout(W, H, 'modal', 1).guests.length);
            assert.equals(0, funStageLayout(W, H, 'light', 1).guests.length);
        }
    });

    suite.test('立繪裁上半身：沒裁過透明邊與裁過的，取到同一塊人物', () => {
        const full = portraitUpperRect({ x: 0, y: 0, width: 1000, height: 1500 }, { width: 1000, height: 1500 }, { x: 0, y: 0 });
        assert.equals('150,0,700,780', [full.x, full.y, full.width, full.height].map(Math.round).join(','));
        assert.isTrue(Math.abs(full.width / full.height - BUST_ASPECT) < 0.01);
        // 透明邊：左 100、右 300、上 60、下 40；中心偏移＝(-100, -10)
        const trimmed = portraitUpperRect({ x: 100, y: 60, width: 600, height: 1400 }, { width: 1000, height: 1500 }, { x: -100, y: -10 });
        assert.equals('150,60,550,720', [trimmed.x, trimmed.y, trimmed.width, trimmed.height].map(Math.round).join(','));
    });

    suite.test('等比縮放、底部對齊', () => {
        const fit = fitBottom({ x: 10, y: 0, w: 100, h: 200 }, 50, 50);
        assert.equals('10,-50,100,100', [fit.x, fit.y, fit.w, fit.h].join(','));
    });

    return suite;
}
