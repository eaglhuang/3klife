/**
 * LifeInfoPanelLayout.test.ts — 街上小面板（店面、無人可練）版面（PROG-2-11077）
 *
 * 12/07 實測：點雜貨鋪後面板有開，但標題與內文被 fitLabel 重設到卡片左下角，壓在按鈕列上；
 * 雜貨鋪 5 顆按鈕擠一列，字縮到 812x375 幾乎看不見。這裡鎖住：各區塊在卡片內、互不重疊、
 * 按鈕熱區不低於 44、按鈕多時分列、內文高度夠放兩行。
 * 另鎖住實跑腳本的節點定位：不可再用 cc.UITransform 屬性（建置版為 undefined，會報 Error 3804 並點到節點左下角）。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    INFO_PANEL_BODY_MIN_H, INFO_PANEL_MAX_PER_ROW, infoPanelLayout, MIN_TOUCH_PX,
} from '../assets/scripts/ui/life/LifeLayoutMetrics';
import type { Rect } from '../assets/scripts/ui/life/LifeLayoutMetrics';

const ROOT = path.resolve(__dirname, '..');

function overlap(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w - 0.001 && b.x < a.x + a.w - 0.001 && a.y < b.y + b.h - 0.001 && b.y < a.y + a.h - 0.001;
}

function inside(r: Rect, w: number, h: number): boolean {
    return r.x >= -0.001 && r.y >= -0.001 && r.x + r.w <= w + 0.001 && r.y + r.h <= h + 0.001;
}

export function createLifeInfoPanelLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeInfoPanelLayout (街上小面板版面 PROG-2-11077)');

    for (const [W, H] of [[812, 375], [1920, 1080]] as const) {
        for (const n of [1, 2, 3, 4, 5]) {
            for (const withStatus of [false, true]) {
                suite.test(`${W}x${H} 按鈕 ${n} 顆${withStatus ? '＋狀態字' : ''}：區塊在卡片內且互不重疊`, () => {
                    const L = infoPanelLayout(W, H, n, withStatus);
                    assert.isTrue(L.cardH <= H, `卡片高 ${L.cardH} 超過畫面 ${H}`);
                    assert.isTrue(L.cardW <= W, `卡片寬 ${L.cardW} 超過畫面 ${W}`);
                    const blocks: Rect[] = [L.title, L.body, ...L.buttons];
                    if (withStatus) {
                        assert.isTrue(L.status !== null, '有狀態字卻沒有狀態區塊');
                        blocks.push(L.status as Rect);
                    } else {
                        assert.isTrue(L.status === null, '沒有狀態字卻給了狀態區塊');
                    }
                    assert.equals(n, L.buttons.length);
                    blocks.forEach((r, i) => {
                        assert.isTrue(r.w > 0 && r.h > 0, `區塊 ${i} 尺寸非正`);
                        assert.isTrue(inside(r, L.cardW, L.cardH), `區塊 ${i} 超出卡片`);
                        for (let j = i + 1; j < blocks.length; j++) {
                            assert.isTrue(!overlap(r, blocks[j]), `區塊 ${i} 與 ${j} 重疊`);
                        }
                    });
                });
            }
        }
    }

    suite.test('按鈕熱區高度不低於 44，內文高度夠放兩行', () => {
        for (const [W, H] of [[812, 375], [1920, 1080]] as const) {
            for (const n of [1, 3, 5]) {
                const L = infoPanelLayout(W, H, n, true);
                for (const b of L.buttons) assert.isTrue(b.h >= MIN_TOUCH_PX, `${W}x${H} 按鈕高 ${b.h} 小於 ${MIN_TOUCH_PX}`);
                assert.isTrue(L.body.h >= INFO_PANEL_BODY_MIN_H - 0.001, `${W}x${H} 內文高 ${L.body.h} 不足`);
            }
        }
    });

    suite.test('標題在最上、按鈕列在最下（修掉字壓在按鈕上）', () => {
        const L = infoPanelLayout(1920, 1080, 5, false);
        const topOfButtons = Math.max(...L.buttons.map((b) => b.y + b.h));
        assert.isTrue(L.title.y >= topOfButtons, '標題掉到按鈕列下面');
        assert.isTrue(L.body.y >= topOfButtons, '內文掉到按鈕列下面');
        assert.isTrue(L.title.y > L.body.y, '標題應在內文上方');
    });

    suite.test('雜貨鋪 5 顆按鈕分兩列，每列最多 3 顆，按鈕寬度夠放四個字', () => {
        const L = infoPanelLayout(812, 375, 5, false);
        const rowYs = new Set(L.buttons.map((b) => Math.round(b.y)));
        assert.equals(2, rowYs.size);
        for (const y of rowYs) {
            const inRow = L.buttons.filter((b) => Math.round(b.y) === y).length;
            assert.isTrue(inRow <= INFO_PANEL_MAX_PER_ROW, `一列 ${inRow} 顆`);
        }
        for (const b of L.buttons) assert.isTrue(b.w >= 100, `按鈕寬 ${b.w} 太窄`);
    });

    suite.test('單顆按鈕：置於卡片內寬度、與內文不重疊', () => {
        const L = infoPanelLayout(1920, 1080, 1, false);
        assert.equals(1, L.buttons.length);
        assert.isTrue(L.buttons[0].w > L.cardW * 0.5, '單顆按鈕應佔滿內寬');
    });

    suite.test('LifeProtoScene.openInfoPanel 用 infoPanelLayout 排版，不再對標題與內文呼叫 fitLabel', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        const start = src.indexOf('private openInfoPanel(');
        const end = src.indexOf('/** 生活層 id → 正式名冊 id', start);
        assert.isTrue(start > 0 && end > start, '找不到 openInfoPanel');
        const body = src.slice(start, end);
        assert.isTrue(body.includes('infoPanelLayout('), 'openInfoPanel 沒有用 infoPanelLayout');
        assert.isTrue(!/fitLabel\((title|body|status)\b/.test(body), 'openInfoPanel 又對標題／內文／狀態字呼叫 fitLabel（會把字重設到左下角）');
    });

    suite.test('實跑腳本 nodeInfo：用字串類名取 UITransform，並點節點中心', () => {
        const src = fs.readFileSync(path.join(ROOT, 'tools_node/playtest-flow.js'), 'utf8');
        const start = src.indexOf('const nodeInfo = async');
        assert.isTrue(start > 0, '找不到 nodeInfo');
        const fn = src.slice(start, src.indexOf('.catch(() => ({ found: false }));', start));
        assert.isTrue(!fn.includes('getComponent(cc.UITransform)'), 'nodeInfo 用了 cc.UITransform 屬性（建置版為 undefined）');
        assert.isTrue(fn.includes("getComponent('cc.UITransform')"), 'nodeInfo 應用字串類名');
        assert.isTrue(fn.includes('anchorPoint'), 'nodeInfo 應依錨點換算成中心');
    });

    return suite;
}
