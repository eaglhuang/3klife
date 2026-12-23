/**
 * LifeQuarrelAvoid.test.ts — 吵架未和好的兩人在大街靠近時要背身走開（純函式）
 *
 * 鎖住：最近一件是 quarrel 才避開；之後和好（reconcile）就不避開；沒紀錄、同一人、讀不到存檔都不避開。
 */
import { assert, TestSuite } from './TestRunner';
import { emptyLifeStory, type LifeStoryState } from '../assets/scripts/core/life/LifeStorySave';
import { shouldAvoidEachOther } from '../assets/scripts/core/life/LifeQuarrelAvoid';

function storyWith(events: Array<'quarrel' | 'reconcile' | 'chat'>): LifeStoryState {
    const story = emptyLifeStory();
    story.pairs['a|b'] = events.map((kind, i) => ({ kind, outcome: 'success', season: i + 1, actorIsFirst: true, ruleId: 'r' }));
    return story;
}

export function createLifeQuarrelAvoidSuite(): TestSuite {
    const suite = new TestSuite('LifeQuarrelAvoid（吵架未和好的兩人靠近時避開）');

    suite.test('吵架後沒和好（最近一件是 quarrel）→ 避開，兩人對調也一樣', () => {
        const story = storyWith(['chat', 'quarrel']);
        assert.isTrue(shouldAvoidEachOther(story, 'a', 'b'));
        assert.isTrue(shouldAvoidEachOther(story, 'b', 'a'));
    });

    suite.test('之後已和好（最近一件是 reconcile）→ 不避開', () => {
        const story = storyWith(['quarrel', 'reconcile']);
        assert.isFalse(shouldAvoidEachOther(story, 'a', 'b'));
    });

    suite.test('沒有紀錄、同一人、或讀不到存檔 → 不避開', () => {
        assert.isFalse(shouldAvoidEachOther(emptyLifeStory(), 'a', 'b'));
        assert.isFalse(shouldAvoidEachOther(storyWith(['quarrel']), 'a', 'a'));
        assert.isFalse(shouldAvoidEachOther(null, 'a', 'b'));
    });

    return suite;
}
