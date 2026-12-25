/**
 * LifeFindButtonBottomReserve1224.test.ts — 結緣／祠堂彈窗的找人鈕避開底部按鈕列
 * 鎖住：底部保留列（整條寬、占高比例）時，找人鈕落在它上方靠右，不與它重疊、不超出畫面。
 */
import { assert, TestSuite } from './TestRunner';
import { layoutFindButton, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';

export function createLifeFindButtonBottomReserveSuite(): TestSuite {
    const suite = new TestSuite('LifeFindButtonBottomReserve1224 (找人鈕避開底部列)');

    suite.test('底部保留 16% 高：找人鈕在保留列上方、仍在右側、不重疊', () => {
        const w = 1080;
        const h = 1920;
        const strip: Rect = { x: -w / 2, y: -h / 2, w, h: h * 0.16 };
        const box = layoutFindButton(w, h, [strip]);
        assert.isTrue(box.fits, '應找到位置');
        assert.isFalse(rectsOverlap(box, strip), '不應蓋到底部按鈕列');
        assert.isTrue(box.y >= strip.y + strip.h - 1e-9, '應在底部列上方');
        assert.isTrue(box.x + box.w > 0, '應靠右');
        assert.isTrue(box.x + box.w <= w / 2 + 1e-9, '不超出右緣');
    });

    suite.test('沒有底部保留列時維持原位（右下角）', () => {
        const w = 1080;
        const h = 1920;
        const box = layoutFindButton(w, h, []);
        assert.isTrue(box.y < -h / 2 + h * 0.1, '仍在右下角');
    });

    return suite;
}
