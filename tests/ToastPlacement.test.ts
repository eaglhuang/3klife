/**
 * ToastPlacement — 提示位置比例與重要等級規則（PROG-2-10311）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { toastBelowHeader, ACADEMY_MOBILE_PORTRAIT_TOP_RATIO, TOAST_PLACEMENT, canDismissImportant, importantHoldSec, isAcademyMobileToastOn, setAcademyMobileToastOn, toastLevelOf, toastBelowBoard, toastOffsetFromCenter } from '../assets/scripts/core/systems/ToastPlacement';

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

    suite.test('學府手機直式：只有一般提示下移，全域常數與其他畫面不變（學府關閉即還原）', () => {
        const W = 412, H = 892;
        const base = toastOffsetFromCenter('normal', W, H);
        assert.isTrue(Math.abs(base.y - H * (0.5 - TOAST_PLACEMENT.portraitNormalTopRatio)) < 1e-9, '預設直式位置不變');
        const acad = toastOffsetFromCenter('normal', W, H, TOAST_PLACEMENT, true);
        assert.isTrue(Math.abs(acad.y - H * (0.5 - ACADEMY_MOBILE_PORTRAIT_TOP_RATIO)) < 1e-9, '學府直式一般提示改用學府比例');
        assert.isTrue(acad.y < base.y, '學府位置比預設低（離頂端更遠）');
        const landscape = toastOffsetFromCenter('normal', 1920, 1080, TOAST_PLACEMENT, true);
        assert.isTrue(Math.abs(landscape.y - 1080 * (0.5 - TOAST_PLACEMENT.normalTopRatio)) < 1e-9, '橫式不受學府偏移影響');
        const important = toastOffsetFromCenter('important', W, H, TOAST_PLACEMENT, true);
        assert.isTrue(Math.abs(important.y) < 1e-9, '重要提示仍在正中央');
        assert.equals(0.25, ACADEMY_MOBILE_PORTRAIT_TOP_RATIO, '學府直式比例');
        assert.isFalse(isAcademyMobileToastOn(), '預設關閉');
        setAcademyMobileToastOn(true);
        assert.isTrue(isAcademyMobileToastOn(), '學府頁面開啟時標記為開');
        setAcademyMobileToastOn(false);
        assert.isFalse(isAcademyMobileToastOn(), '離開學府時還原');
    });

    suite.test('normal toast moves right below a board it would cover, and only then', () => {
        assert.equals(400 - 20 - 80, toastBelowBoard(520, 160, 600, 400, 20));
        assert.equals(100, toastBelowBoard(100, 160, 600, 400, 20));
    });

    suite.test('整頁開著：停在頁首列正下方；同一排的返回鈕也算頁首', () => {
        assert.equals(200 + 10 + 50, toastBelowHeader([{ top: 100, bottom: 160 }, { top: 90, bottom: 200 }, { top: 600, bottom: 700 }], 100, 0, 1920, 10));
    });

    suite.test('標題下方放不下：改到最近的空白，不蓋任何文字或按鈕', () => {
        const rows = [{ top: 500, bottom: 560 }, { top: 570, bottom: 900 }, { top: 910, bottom: 1300 }];
        const at = toastBelowHeader(rows, 112, 135, 1920, 12)!;
        for (const r of rows) assert.isTrue(at + 56 <= r.top || at - 56 >= r.bottom, `${at}`);
        assert.isTrue(at - 56 >= 135, '不進安全區');
        assert.isTrue(at < 500, '選離標題最近的一側');
    });

    suite.test('整頁都塞滿時貼著頁首列；沒有內容時沿用一般位置', () => {
        assert.equals(160 + 10 + 50, toastBelowHeader([{ top: 0, bottom: 160 }, { top: 165, bottom: 1920 }], 100, 0, 1920, 10));
        assert.equals(null, toastBelowHeader([], 100, 0, 1920, 10));
    });

    return suite;
}
