import { TestSuite, assert } from './TestRunner';
import { DS3_RIGHT_COLUMN_WIDTH, ds3BloodlineLayout, ds3BloodlineRegion } from '../assets/scripts/ui/components/character-ds3/Ds3BloodlineTreeGeometry';
import { coverSize } from '../assets/scripts/ui/core/ScreenBackdrop';

/** 左區四邊（host 原點在中心） */
function edges(hostWidth: number, hostHeight: number): { left: number; right: number; top: number; bottom: number } {
    const r = ds3BloodlineRegion(hostWidth, hostHeight);
    return { left: r.x - r.width / 2, right: r.x + r.width / 2, top: r.height / 2, bottom: -r.height / 2 };
}

export function createCharacterDs3BloodlineTreeBoundsSuite(): TestSuite {
    const suite = new TestSuite('CharacterDs3BloodlineTreeBounds');

    suite.test('16:9 設計尺寸：左區 0～1200 寬、1080 高，右緣正好貼右欄', () => {
        const r = ds3BloodlineRegion(1920, 1080);
        assert.equals(1200, r.width);
        assert.equals(1080, r.height);
        assert.equals(-360, r.x);
        assert.equals(960 - DS3_RIGHT_COLUMN_WIDTH, edges(1920, 1080).right);
    });

    suite.test('寬視窗：左區跟著變寬，左貼主體左緣、右貼右欄，中間不留縫', () => {
        for (const w of [2009, 2400, 2832]) {
            const e = edges(w, 1080);
            assert.equals(-w / 2, e.left);
            assert.equals(w / 2 - DS3_RIGHT_COLUMN_WIDTH, e.right);
        }
    });

    suite.test('高視窗（比 16:9 高）：左區上下撐滿主體，不露出底下人物圖', () => {
        const e = edges(1920, 1514);
        assert.equals(757, e.top);
        assert.equals(-757, e.bottom);
    });

    suite.test('底圖 cover：主體比設計寬時，底圖仍蓋滿主體（不留兩側）', () => {
        const fit = coverSize(1024, 768, 2009, 1080);
        assert.isTrue(fit.width >= 2009, `width ${fit.width} < 2009`);
        assert.isTrue(fit.height >= 1080, `height ${fit.height} < 1080`);
    });

    suite.test('直拿 1080×1920：左區整寬在上，右欄在底部整寬，兩者不重疊且合起來剛好蓋滿主體', () => {
        const l = ds3BloodlineLayout(1080, 1920);
        assert.equals('portrait', l.orientation);
        assert.equals(1080, l.region.width);
        assert.equals(1080, l.rightColumn.width);
        // 左區下緣 = 右欄上緣
        assert.equals(l.region.y - l.region.height / 2, l.rightColumn.y + l.rightColumn.height / 2);
        // 上緣貼主體頂、下緣貼主體底
        assert.equals(960, l.region.y + l.region.height / 2);
        assert.equals(-960, l.rightColumn.y - l.rightColumn.height / 2);
        assert.equals(1920, l.region.height + l.rightColumn.height);
    });

    suite.test('直拿：底部分頁鈕橫排高度足夠放 128 的鈕，內容區與分頁鈕不重疊', () => {
        const l = ds3BloodlineLayout(1080, 1920);
        assert.isTrue(l.railDirection === 'horizontal');
        assert.isTrue(l.railHeight >= 128, `rail ${l.railHeight} < 128`);
        assert.equals(l.rightColumn.height, l.contentHeight + l.railHeight);
    });

    suite.test('橫拿（寬 ≥ 高）版面與舊規則相同，右欄仍在右邊、分頁鈕直排', () => {
        const l = ds3BloodlineLayout(1920, 1080);
        assert.equals('landscape', l.orientation);
        assert.equals('vertical', l.railDirection);
        assert.equals(1920 / 2 - DS3_RIGHT_COLUMN_WIDTH / 2, l.rightColumn.x);
        assert.equals(1080, l.contentHeight);
        assert.equals(1080, l.railHeight);
    });

    return suite;
}
