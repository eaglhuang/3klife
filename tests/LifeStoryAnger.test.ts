/**
 * LifeStoryAnger — 怒氣符號要貼著頭：高個子的全身圖（翎毛、兵器、寬披風）不可把符號推到右上。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { angerAnchor, HEAD_TOP_RATIO } from '../assets/scripts/ui/life/LifeStoryFlow';
import { chibiBodyFit, type ChibiBodyFile } from '../assets/scripts/ui/life/LifeChibiBodyScale';

export function createLifeStoryAngerSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryAnger');
    const file = JSON.parse(fs.readFileSync('assets/resources/data/life-chibi-body-scale.json', 'utf8')) as ChibiBodyFile;
    const H = 200;
    const R = 16;

    suite.test('表內每一位（含周瑜、趙雲）符號都在頭頂旁，不跟著圖頂跑', () => {
        assert.equals(HEAD_TOP_RATIO, file.refBody);
        const names = Object.keys(file.bodies);
        for (let i = 0; i < names.length; i++) {
            const fit = chibiBodyFit(file, names[i]);
            const p = angerAnchor({ bodyH: H, r: R, imgH: H * fit.scale, anchorY: fit.footDrop, scaleX: 1, scaleY: 1 });
            assert.isTrue(Math.abs(p.y - (H * file.refBody - R * 0.4)) < 0.01, names[i] + ' y=' + p.y);
            assert.isTrue(Math.abs(p.x) <= H * 0.21, names[i] + ' x=' + p.x);
        }
    });

    suite.test('朝左放左邊、壓扁與節點位移有算進去', () => {
        const right = angerAnchor({ bodyH: H, r: R, imgH: 250, anchorY: 0, scaleX: 1, scaleY: 1 });
        const left = angerAnchor({ bodyH: H, r: R, imgH: 250, anchorY: 0, scaleX: -1, scaleY: 1 });
        assert.equals(-right.x, left.x);
        const squash = angerAnchor({ bodyH: H, r: R, imgH: 250, anchorY: 0, scaleX: 1, scaleY: 0.5, headY: 10 });
        assert.isTrue(Math.abs(squash.y - (10 + H * HEAD_TOP_RATIO * 0.5 - R * 0.4)) < 0.01);
    });

    suite.test('圖比身高矮時不超出圖頂；沒有全身圖用身高', () => {
        assert.isTrue(angerAnchor({ bodyH: H, r: R, imgH: 100, anchorY: 0.1 }).y < 90);
        assert.isTrue(angerAnchor({ bodyH: H, r: R }).y < H);
    });

    return suite;
}
