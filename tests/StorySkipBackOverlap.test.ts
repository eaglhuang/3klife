// @spec-source → D 驗收：直拿時劇場「跳過」壓到右上共用返回鈕
import { assert, TestSuite } from './TestRunner';
import { storySkipRect } from '../assets/scripts/ui/life/LifeSlotSkip';
import { layoutFindButton } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { backButtonCenter, BACK_BUTTON_CSS } from '../assets/scripts/ui/kit/UiBackButton';

export function createStorySkipBackOverlapSuite(): TestSuite {
    const suite = new TestSuite('劇場跳過鈕與返回鈕');

    suite.test('直拿、橫拿都不重疊（含瀏海）', () => {
        const cc = require('cc');
        const saved = cc.view;
        try {
            // [css 寬, css 高, 上安全區 css]
            for (const [cw, ch, safeTop] of [[390, 844, 0], [390, 844, 47], [360, 640, 24], [430, 932, 59], [844, 390, 0], [640, 360, 0], [932, 430, 0]]) {
                for (const scale of [0.5, 1]) {
                    const w = cw / scale, h = ch / scale;
                    cc.view = { getFrameSize: () => ({ width: cw, height: ch }), getDesignResolutionSize: () => ({ width: w, height: h }) };
                    const c = backButtonCenter({ width: w, height: h }, { top: safeTop / scale, right: 0, bottom: 0, left: 0 });
                    const half = BACK_BUTTON_CSS / scale / 2;
                    const skip = storySkipRect(w, h, layoutFindButton(w, h).h);
                    const gap = (c.y - half) - (skip.y + skip.h);
                    const apartX = skip.x + skip.w <= c.x - half;
                    assert.isTrue(apartX || gap >= 0, `${cw}x${ch} 安全區 ${safeTop} 倍率 ${scale}：重疊 ${-gap * scale}px`);
                }
            }
        } finally { cc.view = saved; }
    });

    return suite;
}
