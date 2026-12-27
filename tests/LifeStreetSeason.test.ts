/**
 * 大街季別：畫面（副標、燈光、地面）用主遊戲的季；排程快照仍用生活層自己的 quarter（不影響玩法與亂數）。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';

export function createLifeStreetSeasonSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetSeason (大街季別)');

    suite.test('畫面的季走 viewQuarter，不直接讀 quarter', () => {
        const scene = fs.readFileSync('assets/scripts/ui/life/cocos/LifeProtoScene.ts', 'utf8');
        assert.isTrue(scene.includes('gameTime.currentSeason + (this.quarter - this.startQuarter)'));
        assert.isFalse(scene.includes('seasonOfQuarter(this.quarter)'));
        assert.isFalse(/lighting\.(enter|setQuarter)\(this\.quarter/.test(scene));
    });

    suite.test('排程快照不改用主遊戲的季', () => {
        const scene = fs.readFileSync('assets/scripts/ui/life/cocos/LifeProtoScene.ts', 'utf8');
        assert.isTrue(scene.includes('data: this.lifeData, quarter: this.quarter, slotSeq: this.slotSeq, states: this.states, previous: this.snapshot,'));
    });

    return suite;
}
