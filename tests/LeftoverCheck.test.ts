// @spec-source → 回大廳後貼圖殘留檢查
import { assert, TestSuite } from './TestRunner';
import { compareTextures, LeftoverWatch, topTextures, LEFTOVER_LOADING, LEFTOVER_SETTLE_MS, type TextureRow } from '../assets/scripts/core/systems/LeftoverCheck';

const row = (key: string, bytes: number): TextureRow => ({ key, label: key, bytes, holders: '持有 1' });

export function createLeftoverCheckSuite(): TestSuite {
    const suite = new TestSuite('回大廳貼圖殘留檢查');

    suite.test('1.1 倍內過、超過不過；多出來的大的在前', () => {
        const before = [row('a', 100)];
        assert.isTrue(compareTextures(before, [row('a', 100), row('b', 10)]).pass);
        const over = compareTextures(before, [row('a', 100), row('b', 3), row('c', 8)]);
        assert.isFalse(over.pass);
        assert.equals('c,b', over.leftovers.map((r) => r.key).join());
        assert.equals('b', topTextures([row('a', 1), row('b', 5)], 1)[0].key);
    });

    suite.test('離開一趟回來，等歸還跑完才比一次，之後不重複報', () => {
        let rows = [row('lobby', 100)];
        const watch = new LeftoverWatch(() => rows.slice());
        assert.equals(null, watch.tick(null, 0));
        rows = [row('lobby', 100), row('battle', 50)];
        assert.equals(null, watch.tick('BattleScene', 500));
        assert.equals(null, watch.tick(null, 1000));
        assert.equals(null, watch.tick(null, 1000 + LEFTOVER_SETTLE_MS), '第一次拍只記下總量');
        const text = watch.tick(null, 1000 + LEFTOVER_SETTLE_MS * 2) ?? '';
        assert.isTrue(text.includes('不過') && text.includes('BattleScene') && text.includes('battle'), text);
        assert.equals(null, watch.tick(null, 1500 + LEFTOVER_SETTLE_MS * 2));
    });

    suite.test('按下時拍的基準不被讀取中的重拍蓋掉；讀取頁不算目的地；還在長就再等', () => {
        let rows = [row('lobby', 100)];
        const watch = new LeftoverWatch(() => rows.slice());
        watch.mark(null, 0);
        rows = [row('lobby', 100), row('page', 80)];
        assert.equals(null, watch.tick(null, 5000), '新頁還沒亮起來');
        watch.tick(LEFTOVER_LOADING, 5500);
        watch.tick('BattleScene', 6000);
        watch.tick(LEFTOVER_LOADING, 7000);
        assert.equals(null, watch.tick(null, 8000));
        assert.equals(null, watch.tick(null, 10000));
        rows = [row('lobby', 100), row('page', 80), row('late', 5)];
        assert.equals(null, watch.tick(null, 12000), '還在長');
        const text = watch.tick(null, 14000) ?? '';
        assert.isTrue(text.includes('BattleScene 回大廳') && text.includes('page') && text.includes('late'), text);
    });

    return suite;
}
