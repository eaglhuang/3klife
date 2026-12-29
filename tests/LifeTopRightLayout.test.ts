/**
 * LifeTopRightLayout.test.ts — 大街右上「返回」鈕：信箱不壓返回、返回在最上層、開著的視窗按返回先關最上層
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { backButtonBox, findLayerTarget, topPageToClose, venueEnvelopeClearOfBack, venueEnvelopeRect } from '../assets/scripts/ui/life/LifeVenueCardLayout';
import { layoutFindButton, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { layoutMailEnvelope } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const SIZES = [
    { w: 1280, h: 720 },
    { w: 390, h: 844 },
    { w: 820, h: 1180 },
];
const INSETS = [
    { left: 0, right: 0, top: 0, bottom: 0 },
    { left: 0, right: 0, top: 47, bottom: 34 },   // 直式瀏海＋底部安全區
    { left: 44, right: 44, top: 0, bottom: 21 },  // 橫式左右缺口
];
const SCALES = [1, 2];

function inside(r: Rect, w: number, h: number): boolean {
    return r.x >= -w / 2 && r.y >= -h / 2 && r.x + r.w <= w / 2 && r.y + r.h <= h / 2;
}

export function createLifeTopRightLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeTopRightLayout（大街右上返回鈕）');

    suite.test('返回鈕常數與 UiBackButton 一致（守衛：兩邊不走樣）', () => {
        const src = read('assets/scripts/ui/kit/UiBackButton.ts');
        const num = (name: string): number => {
            const m = src.match(new RegExp(`const ${name} = (\\d+);`));
            assert.isTrue(!!m, `找不到 ${name}`);
            return Number(m![1]);
        };
        assert.isTrue(num('BACK_BUTTON_CSS') === 44, 'BACK_BUTTON_CSS');
        assert.isTrue(num('BACK_BUTTON_EDGE_CSS') === 8, 'BACK_BUTTON_EDGE_CSS');
        assert.isTrue(num('BACK_TOP_PORTRAIT_CSS') === 6, 'BACK_TOP_PORTRAIT_CSS');
    });

    suite.test('返回鈕在右上角、整顆在畫面內（三種尺寸×安全區×縮放）', () => {
        for (const s of SIZES) for (const ins of INSETS) for (const k of SCALES) {
            const b = backButtonBox({ width: s.w, height: s.h }, ins, k);
            assert.isTrue(inside(b, s.w, s.h), `${s.w}x${s.h} 出界`);
            assert.isTrue(b.x + b.w > s.w / 2 - s.w * 0.2, `${s.w}x${s.h} 沒靠右`);
            assert.isTrue(b.y + b.h > s.h / 2 - s.h * 0.2, `${s.w}x${s.h} 沒靠上`);
        }
    });

    suite.test('舊算法會壓到返回（場景還原：表頭最下緣在返回鈕中段）', () => {
        let hit = 0;
        for (const s of SIZES) for (const ins of INSETS) {
            const b = backButtonBox({ width: s.w, height: s.h }, ins, 1);
            const old = venueEnvelopeRect(s.w, s.h, b.y + b.h * 0.5, [], null);
            if (rectsOverlap(old, b)) hit++;
        }
        assert.isTrue(hit > 0, '測試情境應能重現舊的重疊');
    });

    suite.test('店內信封：任何表頭高度都不壓返回鈕（三種尺寸×安全區×縮放）', () => {
        for (const s of SIZES) for (const ins of INSETS) for (const k of SCALES) {
            const b = backButtonBox({ width: s.w, height: s.h }, ins, k);
            for (const f of [0.1, 0.25, 0.5, 0.9]) {
                for (const skip of [null, { x: b.x - b.w, y: b.y - b.h * 0.5, w: b.w, h: b.h }] as (Rect | null)[]) {
                    const env = venueEnvelopeClearOfBack(s.w, s.h, b.y + b.h * f, [], skip, b);
                    assert.isTrue(!rectsOverlap(env, b), `${s.w}x${s.h} f=${f} 信封壓到返回`);
                    assert.isTrue(inside(env, s.w, s.h), `${s.w}x${s.h} f=${f} 信封出界`);
                }
            }
        }
    });

    suite.test('街上信箱：避開返回鈕後不壓返回（放得下時）', () => {
        for (const s of SIZES) for (const ins of INSETS) {
            const b = backButtonBox({ width: s.w, height: s.h }, ins, 1);
            const find = layoutFindButton(s.w, s.h, []);
            const box = layoutMailEnvelope(s.w, s.h, find, [b]);
            if (box.fits) assert.isTrue(!rectsOverlap(box, b), `${s.w}x${s.h} 信箱壓到返回`);
        }
    });

    suite.test('返回鈕先關最上層視窗（依子節點層序取最上面開著的）', () => {
        const kids = ['Scene', 'GroceryShopPanel', 'Find', 'LifeListingBoard'];
        const keys = ['GroceryShopPanel', 'LifeListingBoard'];
        assert.isTrue(topPageToClose(kids, () => true, keys) === 'LifeListingBoard', '應先關最上面的市集看板');
        assert.isTrue(topPageToClose(kids, (n) => n !== 'LifeListingBoard', keys) === 'GroceryShopPanel', '看板關了就關雜貨鋪');
        assert.isTrue(topPageToClose(['Scene'], () => true, []) === null, '沒有視窗回 null');
        assert.isTrue(topPageToClose(['Scene', 'Find'], () => true, ['GroceryShopPanel']) === null, '舊登錄沒有節點就略過，不關');
        assert.isTrue(topPageToClose(['Scene', 'GroceryShopPanel'], () => false, ['GroceryShopPanel']) === null, '節點在但沒開著就略過');
    });

    suite.test('找人鈕層級：開著的頁面之下；沒有頁面就照常放最上面', () => {
        const pages = ['GroceryShopPanel', 'LifeListingBoard'];
        assert.isTrue(findLayerTarget(['Find', 'A', 'LifeListingBoard'], 0, pages) === 1, '找人在前、頁面在後');
        assert.isTrue(findLayerTarget(['A', 'LifeListingBoard', 'Find'], 2, pages) === 1, '找人在上：降到頁面正下方');
        assert.isTrue(findLayerTarget(['LifeListingBoard', 'Find'], 1, pages) === 0, '找人在頁面之上：降到頁面正下方');
        assert.isTrue(findLayerTarget(['Find', '', 'LifeListingBoard'], 0, pages) === 1, '未開的頁面（空名）不算');
        assert.isTrue(findLayerTarget(['Find', 'A'], 0, pages) === null, '沒有頁面回 null');
    });

    suite.test('場景接線：返回鈕層、信封避讓、找人鈕不 toFront 壓頁面', () => {
        const scene = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
        const top = read('assets/scripts/ui/life/cocos/LifeStreetTopBar.ts');
        assert.isTrue(scene.indexOf('venueEnvelopeClearOfBack(') >= 0, '店內信封沒走避讓返回的算法');
        assert.isTrue(scene.indexOf('onStreetTopBack') >= 0, '返回沒接到先關視窗');
        assert.isTrue(scene.indexOf('closeTopPage(') >= 0, '沒有關最上層頁面');
        assert.isTrue(scene.indexOf('raiseBack()') >= 0, '返回沒每幀提到最上層');
        assert.isTrue(scene.indexOf('btn.toFront();') < 0, '找人鈕仍無條件 toFront');
        assert.isTrue(top.indexOf('raiseBack()') >= 0 && top.indexOf('backRect()') >= 0, '頂列缺 raiseBack／backRect');
    });

    return suite;
}
