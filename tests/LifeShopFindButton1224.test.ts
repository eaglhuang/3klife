/** LifeShopFindButton1224 — 店內找人鈕在右下，讓開練習木牌（直 412、橫 892）。 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { layoutFindButton, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const SRC = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');

export function createLifeShopFindButton1224Suite(): TestSuite {
    const suite = new TestSuite('LifeShopFindButton1224', 1);

    suite.test('直 412、橫 892：鈕在右下區且不蓋右下的木牌', () => {
        for (const [w, h] of [[412, 892], [892, 412]]) {
            const sign: Rect = { x: w / 2 - w * 0.18, y: -h / 2 + h * 0.07, w: w * 0.13, h: 56 };
            const b = layoutFindButton(w, h, [sign]);
            assert.isTrue(b.fits, `${w}x${h} 放得下`);
            assert.isFalse(rectsOverlap(b, sign), `${w}x${h} 不蓋木牌`);
            assert.isTrue(b.x > 0 && b.y + b.h < 0, `${w}x${h} 在右下`);
        }
    });

    suite.test('店內把練習木牌列入找人鈕避讓', () => {
        const body = SRC.slice(SRC.indexOf('private refreshFindButton()'), SRC.indexOf('private collectButtonRects('));
        assert.isTrue(body.indexOf('isShopInterior()') >= 0 && body.indexOf('this.practiceSpots') >= 0);
    });

    return suite;
}
