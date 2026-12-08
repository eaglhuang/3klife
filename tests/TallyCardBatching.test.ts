/**
 * TallyCardBatching.test.ts — 虎符卡面板合批（PROG-2-9714）
 * 實機量測：卡上文字改點陣快取後，面板繪製次數 48 → 20（每卡 12 → 5）。這裡鎖住接線，避免日後被改回。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { redrawIfDrawKeyChanged } from '../assets/scripts/ui/components/ShortBandRedraw';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

export function createTallyCardBatchingSuite(): TestSuite {
    const suite = new TestSuite('TallyCardBatching (虎符卡面板合批 PROG-2-9714)');

    suite.test('卡上文字只從 NONE 改成點陣快取（不用 CHAR），且在字串設好之後才切', () => {
        const src = read('assets/scripts/ui/components/TigerTallyComposite.ts');
        assert.isTrue(src.includes('if (label.cacheMode === Label.CacheMode.NONE) label.cacheMode = Label.CacheMode.BITMAP;'));
        assert.isFalse(src.includes('Label.CacheMode.CHAR'), '字元圖集是全專案稀缺預算，卡面不可用 CHAR');
        const populate = src.slice(src.indexOf('private _populateCards'));
        const starsAt = populate.indexOf('this._applyFaceTexts(slot, face);');
        const switchAt = populate.indexOf('useBitmapCacheForCardLabels(cardNode);');
        assert.isTrue(starsAt > 0 && switchAt > starsAt, '要在最後一個字串設好之後才切快取模式');
    });

    suite.test('缺額帶幾何鍵沒變就不 clear 不重畫；幾何改變才 clear 重畫（PROG-2-10697）', () => {
        class MockGraphics {
            clears = 0;
            draws = 0;
            clear(): void { this.clears++; }
        }
        const keys = new WeakMap<MockGraphics, string>();
        const g = new MockGraphics();
        const draw = (gg: MockGraphics): void => { gg.draws++; };

        assert.isTrue(redrawIfDrawKeyChanged(keys, g, '200x60', draw), '首次必須重畫');
        assert.isFalse(redrawIfDrawKeyChanged(keys, g, '200x60', draw), '同尺寸重刷不重畫');
        assert.isFalse(redrawIfDrawKeyChanged(keys, g, '200x60', draw), '連續同尺寸仍不重畫');
        assert.equals(1, g.clears, '同尺寸三次只能 clear 一次');
        assert.equals(1, g.draws, '同尺寸三次只能畫一次');

        assert.isTrue(redrawIfDrawKeyChanged(keys, g, '200x84', draw), '幾何改變要重畫');
        assert.equals(2, g.clears, '幾何改變要 clear');
        assert.equals(2, g.draws, '幾何改變要重畫');
        assert.isFalse(redrawIfDrawKeyChanged(keys, g, '200x84', draw), '改完後同尺寸又不重畫');
    });

    return suite;
}
