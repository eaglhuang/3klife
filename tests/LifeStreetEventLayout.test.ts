/**
 * LifeStreetEventLayout — 街頭小事彈窗：直式與橫式、各種父節點原點都在畫面內、文字換行、轉向後重排
 *
 * 父節點原點（anchor）可能在中心（生活場景根）或左下角（anchor 0,0 的 UITransform）。
 * 這裡用真實的 anchor 換算：父節點本地座標 → 畫面座標（畫面左下為 0,0），驗四個邊都在畫面內，
 * 不只驗尺寸模型數字。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    STREET_CHOICE_COUNT, STREET_PANEL_PAD, streetPanelCenter, streetPanelLayout, streetPanelSize,
} from '../assets/scripts/ui/life/LifeStreetEventLayout';
import type { StreetRect } from '../assets/scripts/ui/life/LifeStreetEventLayout';

const PANEL_SRC = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/life/cocos/LifeStreetEventPanel.ts'), 'utf-8');

const CANVASES: Array<[number, number]> = [[390, 844], [1080, 1920], [844, 390], [1920, 1080], [412, 915], [2340, 1080]];
/** 父節點原點：0,0＝左下（anchor 0,0）；0.5,0.5＝中心（場景根）；1,1＝右上 */
const ANCHORS: Array<[number, number]> = [[0, 0], [0.5, 0.5], [1, 1]];

interface Placed { name: string; r: StreetRect }

/** 依父節點 anchor 把彈窗所有區塊換算成畫面座標（左下為 0,0） */
function placeOnScreen(W: number, H: number, aX: number, aY: number): { panel: Placed; blocks: Placed[]; size: { w: number; h: number } } {
    const size = streetPanelSize(W, H);
    const L = streetPanelLayout(size.w, size.h);
    const c = streetPanelCenter(W, H, aX, aY);
    // panel 節點位置（父節點本地）＝中心－半個彈窗；本地座標 → 畫面座標要加上 anchor × 父節點尺寸
    const toScreen = (r: StreetRect, name: string): Placed => ({
        name,
        r: { x: c.x - size.w / 2 + r.x + aX * W, y: c.y - size.h / 2 + r.y + aY * H, w: r.w, h: r.h },
    });
    const blocks: Placed[] = [
        toScreen(L.title, 'title'), toScreen(L.line, 'line'), toScreen(L.reply, 'reply'), toScreen(L.hint, 'hint'),
        ...L.choices.map((r, i) => toScreen(r, `choice${i}`)),
        toScreen(L.close, 'close'),
    ];
    const panel = toScreen({ x: 0, y: 0, w: size.w, h: size.h }, 'panel');
    return { panel, blocks, size };
}

function inside(r: StreetRect, W: number, H: number): boolean {
    return r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= W + 1e-6 && r.y + r.h <= H + 1e-6;
}

function overlap(a: StreetRect, b: StreetRect): boolean {
    return a.x < b.x + b.w - 0.001 && b.x < a.x + a.w - 0.001 && a.y < b.y + b.h - 0.001 && b.y < a.y + a.h - 0.001;
}

export function createLifeStreetEventLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetEventLayout（街頭小事彈窗尺寸與定位）');

    suite.test('彈窗寬高不超出畫布（扣掉留白），直式與橫式皆然', () => {
        for (const [w, h] of CANVASES) {
            const s = streetPanelSize(w, h);
            assert.isTrue(s.w <= w - STREET_PANEL_PAD * 2 + 1e-6, `${w}x${h} 寬超出`);
            assert.isTrue(s.h <= h - STREET_PANEL_PAD * 2 + 1e-6, `${w}x${h} 高超出`);
            assert.isTrue(s.w > 0 && s.h > 0, `${w}x${h} 寬高需為正`);
        }
    });

    suite.test('寬畫布維持設計上限 720×580；窄直式縮到畫布內', () => {
        assert.equals(720, streetPanelSize(1920, 1080).w);
        assert.equals(580, streetPanelSize(1920, 1080).h);
        assert.equals(390 - STREET_PANEL_PAD * 2, streetPanelSize(390, 844).w);
    });

    for (const [aX, aY] of ANCHORS) {
        for (const [W, H] of CANVASES) {
            suite.test(`父節點 anchor(${aX},${aY}) ${W}x${H}：彈窗四邊與所有區塊都在畫面內`, () => {
                const { panel, blocks } = placeOnScreen(W, H, aX, aY);
                assert.isTrue(inside(panel.r, W, H), `彈窗超出畫面 ${JSON.stringify(panel.r)}`);
                for (const b of blocks) {
                    assert.isTrue(b.r.w > 0 && b.r.h > 0, `${b.name} 尺寸非正`);
                    assert.isTrue(inside(b.r, W, H), `${b.name} 超出畫面 ${JSON.stringify(b.r)}`);
                    assert.isTrue(b.r.x >= panel.r.x - 1e-6 && b.r.y >= panel.r.y - 1e-6 && b.r.x + b.r.w <= panel.r.x + panel.r.w + 1e-6 && b.r.y + b.r.h <= panel.r.y + panel.r.h + 1e-6, `${b.name} 超出彈窗`);
                }
            });
        }
    }

    suite.test('父節點原點在中心或左下，彈窗中心都落在畫面中心（不再右上偏移）', () => {
        for (const [aX, aY] of ANCHORS) {
            for (const [W, H] of CANVASES) {
                const { panel } = placeOnScreen(W, H, aX, aY);
                assert.isTrue(Math.abs(panel.r.x + panel.r.w / 2 - W / 2) < 1e-6, `${aX},${aY} ${W}x${H} 水平未置中`);
                assert.isTrue(Math.abs(panel.r.y + panel.r.h / 2 - H / 2) < 1e-6, `${aX},${aY} ${W}x${H} 垂直未置中`);
            }
        }
    });

    suite.test('區塊互不重疊：說明、回應、效果、三個選項與離開鈕', () => {
        for (const [W, H] of CANVASES) {
            const { blocks } = placeOnScreen(W, H, 0, 0);
            for (let i = 0; i < blocks.length; i++) {
                for (let j = i + 1; j < blocks.length; j++) {
                    assert.isTrue(!overlap(blocks[i].r, blocks[j].r), `${W}x${H} ${blocks[i].name} 與 ${blocks[j].name} 重疊`);
                }
            }
            assert.equals(STREET_CHOICE_COUNT, blocks.filter((b) => b.name.startsWith('choice')).length);
        }
    });

    suite.test('矮畫布（橫式手機）整體縮小仍不超出，選項數不變', () => {
        const L = streetPanelLayout(358, 200);
        assert.equals(STREET_CHOICE_COUNT, L.choices.length);
        for (const r of [L.title, L.line, L.reply, L.hint, L.close, ...L.choices]) {
            assert.isTrue(r.y >= -1e-6 && r.y + r.h <= 200 + 1e-6, '高度不足時超出');
        }
    });

    suite.test('接線守衛：依父節點尺寸與中心排位，轉向時重排，說明與選項文字換行', () => {
        assert.isTrue(PANEL_SRC.indexOf('streetPanelSize(W, H)') >= 0, '依父節點尺寸定寬高');
        assert.isTrue(PANEL_SRC.indexOf('streetPanelCenter(W, H, anchorX, anchorY)') >= 0, '依父節點 anchor 取中心');
        assert.isTrue(PANEL_SRC.indexOf('protected update(): void') >= 0 && PANEL_SRC.indexOf('this.relayout()') >= 0, '轉向每幀重排');
        assert.isTrue(PANEL_SRC.indexOf('lb.enableWrapText = true; // 窄畫布時文字換行') >= 0, '說明文字換行');
        assert.isTrue(PANEL_SRC.indexOf('lb.enableWrapText = true;\n            this.choiceLbs.push(lb);') >= 0, '選項文字換行');
    });

    return suite;
}
