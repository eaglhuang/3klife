/**
 * ToastPlacement — 提示位置比例與重要等級規則（PROG-2-10311）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { TOAST_PLACEMENT, canDismissImportant, importantHoldSec, toastLevelOf, toastOffsetFromCenter } from '../assets/scripts/core/systems/ToastPlacement';

export function createToastPlacementSuite(): TestSuite {
    const suite = new TestSuite('ToastPlacement (提示位置與重要等級 PROG-2-10311)');

    suite.test('一般提示在畫面中上方：離頂端 25～30%、水平置中', () => {
        assert.isTrue(TOAST_PLACEMENT.normalTopRatio >= 0.25 && TOAST_PLACEMENT.normalTopRatio <= 0.3);
        const o = toastOffsetFromCenter('normal', 1920, 1080);
        assert.equals(0, o.x);
        assert.isTrue(Math.abs(o.y - 1080 * (0.5 - TOAST_PLACEMENT.normalTopRatio)) < 1e-9);
        assert.isTrue(o.y > 0, '比畫面中心高');
    });

    suite.test('位置只看比例：直式容器用直屏專用位置（較高，不壓上方按鈕）', () => {
        const o = toastOffsetFromCenter('normal', 1080, 1920);
        assert.isTrue(Math.abs(o.y - 1920 * (0.5 - TOAST_PLACEMENT.portraitNormalTopRatio)) < 1e-9);
    });

    suite.test('重要提示停在畫面正中央', () => {
        const o = toastOffsetFromCenter('important', 1920, 1080);
        assert.equals(0, o.y);
    });

    suite.test('容器尺寸無效時不偏移', () => {
        assert.equals(0, toastOffsetFromCenter('normal', 0, 1080).y);
        assert.equals(0, toastOffsetFromCenter('normal', 1920, NaN).y);
    });

    suite.test('等級字串收斂：只有 important 算重要', () => {
        assert.equals('important', toastLevelOf('important'));
        assert.equals('normal', toastLevelOf('normal'));
        assert.equals('normal', toastLevelOf(undefined));
        assert.equals('normal', toastLevelOf('IMPORTANT'));
    });

    suite.test('重要提示停留：未指定用預設，指定的不少於下限', () => {
        assert.equals(TOAST_PLACEMENT.importantDefaultHoldSec, importantHoldSec(undefined));
        assert.equals(TOAST_PLACEMENT.importantMinHoldSec, importantHoldSec(0.1));
        assert.equals(4, importantHoldSec(4));
    });

    suite.test('重要提示出現未滿最短停留，點擊不能收掉', () => {
        assert.isFalse(canDismissImportant(1000, 1000 + TOAST_PLACEMENT.importantMinHoldSec * 1000 - 1));
        assert.isTrue(canDismissImportant(1000, 1000 + TOAST_PLACEMENT.importantMinHoldSec * 1000));
    });

    suite.test('黑幕半透明（不是全黑也不是全透明）', () => {
        assert.isTrue(TOAST_PLACEMENT.dim.a > 0 && TOAST_PLACEMENT.dim.a < 255);
    });

    suite.test('重要提示暗幕不攔點擊：不掛 BlockInputEvents、暗幕節點不掛觸控監聽（PROG-2-10367）', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/components/ToastMessage.ts'), 'utf8');
        assert.isFalse(/addComponent\(BlockInputEvents\)/.test(src), 'ToastMessage 不可再對暗幕加 BlockInputEvents');
        assert.isFalse(/dim\.on\(Node\.EventType/.test(src), '暗幕節點不可掛觸控監聽（會吃掉底下的點擊）');
        assert.isTrue(/input\.on\(Input\.EventType\.TOUCH_END/.test(src), '收掉提示改走全域放開事件');
        assert.isTrue(/_hideDim\(\): void \{\s*this\._bindDismissInput\(false\)/.test(src), '暗幕關閉時必須解除全域監聽');
    });

    return suite;
}
