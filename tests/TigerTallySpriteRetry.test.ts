/**
 * TigerTallySpriteRetry.test.ts — 兵卡卡圖載入失敗重試（300／900／2700 毫秒，最多 3 次；離場取消）（卡片修法 件2）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { loadSpriteWithRetry, SPRITE_RETRY_DELAYS_MS } from '../assets/scripts/ui/components/SpriteLoadRetry';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

export function createTigerTallySpriteRetrySuite(): TestSuite {
    const suite = new TestSuite('TigerTallySpriteRetry (卡圖載入重試)');

    suite.test('失敗 3 次後停止（共 4 次呼叫，等待 300／900／2700）', async () => {
        let calls = 0;
        const waits: number[] = [];
        const frame = await loadSpriteWithRetry<string>(async () => { calls++; return null; }, {
            wait: async (ms) => { waits.push(ms); },
            isCancelled: () => false,
        });
        assert.equals(null, frame);
        assert.equals(4, calls);
        assert.equals(JSON.stringify([300, 900, 2700]), JSON.stringify(waits));
        assert.equals(JSON.stringify([300, 900, 2700]), JSON.stringify(SPRITE_RETRY_DELAYS_MS));
    });

    suite.test('第 2 次成功就回傳，不再重試', async () => {
        let calls = 0;
        const frame = await loadSpriteWithRetry<string>(async () => (++calls === 2 ? 'frame' : null), {
            wait: async () => {},
            isCancelled: () => false,
        });
        assert.equals('frame', frame);
        assert.equals(2, calls);
    });

    suite.test('離場後不再重試（等待中取消）', async () => {
        let calls = 0;
        let cancelled = false;
        const frame = await loadSpriteWithRetry<string>(async () => { calls++; return null; }, {
            wait: async () => { cancelled = true; },
            isCancelled: () => cancelled,
        });
        assert.equals(null, frame);
        assert.equals(1, calls);
    });

    suite.test('TigerTallyComposite 銷毀時取消重試', () => {
        const src = read('assets/scripts/ui/components/TigerTallyComposite.ts');
        const m = src.match(/protected onDestroy\(\): void \{([\s\S]*?)\n    \}/);
        assert.isTrue(Boolean(m && m[1].includes('this._cancelSpriteRetries()')), 'onDestroy 需呼叫 _cancelSpriteRetries');
        assert.isTrue(src.includes('loadSpriteWithRetry(load'), '卡圖載入需走重試');
    });

    return suite;
}
