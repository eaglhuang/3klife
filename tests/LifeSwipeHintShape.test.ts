/**
 * LifeSwipeHintShape — 「往右滑」底板圓角：半徑規則與「尺寸不變不重畫」
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { SwipeHintShapeCache, swipeHintRadius, SWIPE_HINT_RADIUS_MAX_CSS } from '../assets/scripts/ui/life/LifeSwipeHintShape';

const ROOT = path.resolve(__dirname, '..');
const SCENE = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');

export function createLifeSwipeHintShapeSuite(): TestSuite {
    const suite = new TestSuite('LifeSwipeHintShape（右滑提示底板圓角）');

    suite.test('半徑約為高度一半，上限 12 CSS px', () => {
        assert.equals(SWIPE_HINT_RADIUS_MAX_CSS, 12);
        // 高 40、css 1：一半 20，但上限 12
        assert.equals(12, swipeHintRadius(40, 1));
        // 高 16、css 1：一半 8，低於上限
        assert.equals(8, swipeHintRadius(16, 1));
        // css 2（大螢幕）：上限 24，高度一半更小時仍取一半
        assert.equals(10, swipeHintRadius(20, 2));
        assert.equals(24, swipeHintRadius(100, 2));
    });

    suite.test('尺寸不變不重畫：同尺寸呼叫多次只有第一次要求重畫', () => {
        const cache = new SwipeHintShapeCache();
        const r = swipeHintRadius(60, 1);
        const redraws = [1, 2, 3, 4, 5].map(() => cache.update(300, 60, r)).filter((x) => x);
        assert.equals(1, redraws.length, '同尺寸只重畫一次');
    });

    suite.test('尺寸或半徑改變才重畫；reset 後會再畫', () => {
        const cache = new SwipeHintShapeCache();
        assert.isTrue(cache.update(300, 60, 12));
        assert.isFalse(cache.update(300, 60, 12));
        assert.isTrue(cache.update(320, 60, 12), '寬度變');
        assert.isTrue(cache.update(320, 60, 10), '半徑變');
        cache.reset();
        assert.isTrue(cache.update(320, 60, 10), 'reset 後重畫');
    });

    suite.test('場景接線：只在 cache 要求時才畫；底板 Sprite 關閉改由 Graphics 畫', () => {
        assert.isTrue(SCENE.indexOf('if (this.swipeHintRound && this.swipeHintShape.update(bgW, bgH, radius)) {') >= 0, '重畫要過 cache');
        assert.isTrue(SCENE.indexOf("if (rect) rect.enabled = false;") >= 0, '矩形 Sprite 關閉');
        assert.isTrue(SCENE.indexOf("g.roundRect(0, 0, bgW, bgH, radius);") >= 0, '圓角 roundRect');
        assert.isTrue(SCENE.indexOf("newUiNode('SwipeHintRound', this.swipeHintBg)") >= 0, '子節點 Graphics');
        // 不攔觸控：圓角子節點沒有 touch 監聽
        const block = SCENE.slice(SCENE.indexOf("this.swipeHintRound = newUiNode"), SCENE.indexOf("this.swipeHintRound = newUiNode") + 200);
        assert.isTrue(block.indexOf('TOUCH') < 0, '不掛觸控');
    });

    suite.test('右滑提示位置：移到底欄上緣單獨一行（緊貼底欄上緣、不蓋底欄），不再置於畫布下方 10%', () => {
        assert.isTrue(SCENE.indexOf('const lineY = Math.max(find.y + find.h, bar ? bar.y + bar.h : -this.h / 2) + 8 * unitOf(this.w, this.h);') >= 0, '單行 y 取底欄上緣（或找家鈕上緣）加 8 單位');
        assert.isTrue(SCENE.indexOf('const bgY = lineY;') >= 0, '底板 y 直接用底欄上緣那一行');
        assert.isTrue(SCENE.indexOf('const bgY = -this.h / 2 + this.h * 0.1 + bgH / 2;') < 0, '不再置於畫布下方 10%');
    });

    return suite;
}
