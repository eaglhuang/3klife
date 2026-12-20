/**
 * StarUpBatch.test.ts — 升星合併一頁與第一年不自動跳頁（新手轉蛋流程 PR4）headless 測試
 *
 * 鎖住：沒有升星不開頁；多位升星合併成一個摘要、代表武將取最高稀有度；同稀有度取先進來者；
 * 第一年不自動開、第二年起自動。
 */
import { assert, TestSuite } from './TestRunner';
import { STAR_UP_AUTO_OPEN_FROM_YEAR, starUpAutoOpens, summarizeStarUpBatch, type StarUpBatchEntry } from '../assets/scripts/core/systems/StarUpBatch';

const entry = (id: string, rarityRank: number): StarUpBatchEntry => ({ generalId: id, name: id, rarityRank, capBefore: 3, capAfter: 4 });

export function createStarUpBatchSuite(): TestSuite {
    const suite = new TestSuite('StarUpBatch (升星合併一頁＋第一年不自動跳)');

    suite.test('沒有任何升星不產生摘要', () => {
        assert.equals(null, summarizeStarUpBatch([]));
    });

    suite.test('單一升星：代表武將就是它，數量為 1', () => {
        const s = summarizeStarUpBatch([entry('a', 2)]);
        assert.equals('a', s!.speaker.generalId);
        assert.equals(1, s!.count);
    });

    suite.test('多位升星合併成一個摘要，代表武將取稀有度最高者', () => {
        const s = summarizeStarUpBatch([entry('a', 1), entry('b', 4), entry('c', 2)]);
        assert.equals('b', s!.speaker.generalId);
        assert.equals(3, s!.count);
        assert.equals('a,b,c', s!.entries.map((e) => e.generalId).join(','));
    });

    suite.test('同稀有度取先進來的武將當代表', () => {
        const s = summarizeStarUpBatch([entry('a', 3), entry('b', 3)]);
        assert.equals('a', s!.speaker.generalId);
    });

    suite.test('第一年不自動跳升星頁，第二年起自動', () => {
        assert.equals(2, STAR_UP_AUTO_OPEN_FROM_YEAR);
        assert.equals(false, starUpAutoOpens(1));
        assert.equals(true, starUpAutoOpens(2));
        assert.equals(true, starUpAutoOpens(5));
    });

    return suite;
}
