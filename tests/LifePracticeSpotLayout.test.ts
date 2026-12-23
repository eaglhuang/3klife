/**
 * LifePracticeSpotLayout.test.ts — 練習熱區文字與觸控範圍（直式店內用 venueArtRect 換算）、往右滑提示的隱藏條件。
 * 用原型＋假 this，不建 Cocos 節點。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { venueArtRect, type VenueSlotsFile } from '../assets/scripts/ui/life/LifeVenueSlots';

type Fake = Record<string, any>;
const ROOT = path.join(__dirname, '..');
const SLOTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'life-venue-slots.json'), 'utf8')) as VenueSlotsFile;
const SPOTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'life-practice-hotspots.json'), 'utf8')).hotspots as { id: string; sceneId: string; x: number; y: number; w: number; h: number; labelKey: string }[];
const SRC = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');

function fakeNode(): Fake {
    const comp: Fake = { w: 0, h: 0, setContentSize(w: number, h: number) { comp.w = w; comp.h = h; }, setAnchorPoint() {} };
    return { x: 0, y: 0, comp, setPosition(x: number, y: number) { this.x = x; this.y = y; }, getComponent() { return comp; } };
}

function fakeSpot(spot: typeof SPOTS[number], w: number, h: number, shopW: number): Fake {
    return { spot, node: fakeNode(), hit: fakeNode(), label: { string: '鍛造・點鐵砧', fontSize: 0, lineHeight: 0, overflow: 0, node: fakeNode() } };
}

function fakeScene(w: number, h: number, sceneId: string, shop: boolean): Fake {
    const self: Fake = Object.create(LifeProtoScene.prototype);
    self.w = w; self.h = h; self.worldW = shop ? w : w * 1.5; self.practiceSceneId = sceneId;
    self.isShopInterior = () => shop;
    self.practiceSpots = SPOTS.filter((s) => s.sceneId === sceneId).map((s) => fakeSpot(s, w, h, self.worldW));
    return self;
}

function layout(self: Fake): void {
    (LifeProtoScene.prototype as unknown as Fake).layoutPracticeSpots.call(self, self.worldW, self.h);
}

export function createLifePracticeSpotLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifePracticeSpotLayout (練習熱區字級與觸控、直式換算)');

    suite.test('直式店內：鐵砧熱區用 venueArtRect 換算，中心落在底圖矩形內（不是整條寬的比例）', () => {
        const w = 1080, h = 1920;
        const self = fakeScene(w, h, 'mkt_smithy', true);
        layout(self);
        const rect = venueArtRect(SLOTS, 'mkt_smithy', w, h);
        const anvil = self.practiceSpots[0];
        const expectCx = rect.x + (0.4 + 0.105 / 2) * rect.w;
        const cx = anvil.node.x + anvil.node.comp.w / 2;
        assert.isTrue(Math.abs(cx - expectCx) < 1, `中心應為 ${expectCx}，實際 ${cx}`);
    });

    suite.test('字級：至少 24 畫布單位且至少 12 CSS px（CSS px＝短邊／390）', () => {
        for (const [w, h] of [[1080, 1920], [1920, 1080]]) {
            const self = fakeScene(w, h, 'mkt_smithy', w < h);
            layout(self);
            const css = Math.min(w, h) / 390;
            const lb = self.practiceSpots[0].label;
            assert.isTrue(lb.fontSize >= 24, `字級應 ≥ 24，實際 ${lb.fontSize}`);
            assert.isTrue(lb.fontSize >= 12 * css - 1e-9, `字級應 ≥ 12 CSS px（${12 * css}），實際 ${lb.fontSize}`);
            assert.equals(Label_NONE, lb.overflow, '不縮字：overflow 應為 NONE');
        }
    });

    suite.test('觸控範圍至少 44 CSS px，且木牌與觸控框都在畫面內', () => {
        const w = 1080, h = 1920;
        const css = Math.min(w, h) / 390;
        for (const sid of ['mkt_smithy', 'mkt_tavern']) {
            const self = fakeScene(w, h, sid, true);
            layout(self);
            for (const ps of self.practiceSpots) {
                assert.isTrue(ps.hit.comp.w >= 44 * css - 1e-9, `${ps.spot.id} 觸控寬應 ≥ 44 CSS px`);
                assert.isTrue(ps.hit.comp.h >= 44 * css - 1e-9, `${ps.spot.id} 觸控高應 ≥ 44 CSS px`);
                const bx = ps.node.x, bw = ps.node.comp.w;
                assert.isTrue(bx >= -w / 2 - 1e-6 && bx + bw <= w / 2 + 1e-6, `${ps.spot.id} 木牌不可出畫面`);
            }
        }
    });

    suite.test('往右滑提示：疊層開著時隱藏；字級 ≥ 14 CSS px；原始碼有 anyOverlayOpen 把關且每幀同步', () => {
        assert.isTrue(/if \(!n \|\| this\.anyOverlayOpen\(\)\)/.test(SRC), '刷新時應以 anyOverlayOpen 隱藏');
        assert.isTrue(/this\.lighting\.update\(dt\);\r?\n\s*this\.refreshSwipeHint\(\);/.test(SRC), '每幀同步一次');
        assert.isTrue(/Math\.max\(14, Math\.ceil\(14 \* css\)\)/.test(SRC), '字級至少 14 CSS px');
        assert.isTrue(/'SwipeHintBg', new Color\(0, 0, 0, 150\)/.test(SRC), '半透明深色底框');
    });

    return suite;
}

const Label_NONE = 0;
