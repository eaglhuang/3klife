/**
 * LifeCookingFindWire1223.test.ts — 做菜面板的找人鈕：卡片讓出右下角、找人鈕在畫面內、接線守衛
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { cookingCardSize } from '../assets/scripts/ui/life/LifeCookingPanelLayout';
import { layoutFindButton, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const ROOT = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const COOK_SRC = read('assets/scripts/ui/life/cocos/LifeCookingShopPanel.ts');
const SCENE_SRC = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');

/** 直拿寬 412（高 892）與橫拿寬 892（高 412） */
const SIZES: { name: string; w: number; h: number }[] = [
    { name: '直拿 412x892', w: 412, h: 892 },
    { name: '橫拿 892x412', w: 892, h: 412 },
];

function cardRect(w: number, h: number, withFind: boolean): Rect {
    const c = cookingCardSize(w, h, withFind);
    return { x: -c.w / 2, y: -c.h / 2, w: c.w, h: c.h };
}

function inside(r: Rect, w: number, h: number): boolean {
    return r.x >= -w / 2 - 0.001 && r.y >= -h / 2 - 0.001 && r.x + r.w <= w / 2 + 0.001 && r.y + r.h <= h / 2 + 0.001;
}

export function createLifeCookingFindWire1223Suite(): TestSuite {
    const suite = new TestSuite('LifeCookingFindWire1223 (做菜面板找人鈕)');

    suite.test('沒有找人鈕時卡片尺寸不變（寬 min(0.9w,720)、高 min(0.9h,1000)）', () => {
        for (const s of SIZES) {
            const c = cookingCardSize(s.w, s.h, false);
            assert.isTrue(Math.abs(c.w - Math.min(s.w * 0.9, 720)) < 0.001, s.name + ' 寬');
            assert.isTrue(Math.abs(c.h - Math.min(s.h * 0.9, 1000)) < 0.001, s.name + ' 高');
        }
    });

    suite.test('有找人鈕：找人鈕在畫面內、放得下，且不與卡片重疊（直拿、橫拿都一樣）', () => {
        for (const s of SIZES) {
            const fb = layoutFindButton(s.w, s.h, []);
            assert.isTrue(fb.fits, s.name + ' 找人鈕放得下');
            assert.isTrue(inside(fb, s.w, s.h), s.name + ' 找人鈕不超框');
            const card = cardRect(s.w, s.h, true);
            assert.isTrue(inside(card, s.w, s.h), s.name + ' 卡片不超框');
            assert.isFalse(rectsOverlap(card, fb), s.name + ' 卡片不蓋找人鈕');
        }
    });

    suite.test('有找人鈕時卡片仍夠大，文字區不會被壓到太小', () => {
        for (const s of SIZES) {
            const c = cookingCardSize(s.w, s.h, true);
            assert.isTrue(c.w >= 260, s.name + ' 卡寬 ' + c.w);
            assert.isTrue(c.h >= 240, s.name + ' 卡高 ' + c.h);
        }
    });

    suite.test('接線守衛：做菜面板掛共用找人鈕、可暫停與收工；場景在做菜時掛找人、找人「帶我去」先收工、關找人頁接著做', () => {
        assert.isTrue(COOK_SRC.indexOf('LifeFindButton.mount(root') >= 0, '面板掛找人鈕');
        assert.isTrue(COOK_SRC.indexOf('pauseForFind(): void') >= 0 && COOK_SRC.indexOf('resumeAfterFind(): void') >= 0, '暫停與接著做');
        assert.isTrue(COOK_SRC.indexOf('cookingCardSize(this.w, this.h, !!this.find)') >= 0, '卡片讓出右下角');
        assert.isTrue(SCENE_SRC.indexOf('private openFindFromCooking(): void') >= 0, '場景開找人（做菜中）');
        assert.isTrue(SCENE_SRC.indexOf('this.cookingPanel?.close(); this.visitLife(lifeId);') >= 0, '帶我去先收工');
        assert.isTrue(SCENE_SRC.indexOf('onClose: () => this.cookingPanel?.resumeAfterFind()') >= 0, '關找人頁接著做');
        assert.isTrue(SCENE_SRC.indexOf("onTap: () => this.openFindFromCooking()") >= 0, '面板找人鈕接到場景');
    });

    return suite;
}
