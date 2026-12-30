/**
 * WeddingGuestQHeads.test.ts — 婚禮四位賓客 Q 頭素材齊全（PM 17:35 下一件 B）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const DIR = path.join(__dirname, '..', 'assets', 'resources', 'life', 'wedding', 'guest_qheads');
const GUESTS = ['guest_older_man', 'guest_older_woman', 'guest_young_man', 'guest_young_woman'];

export function createWeddingGuestQHeadsSuite(): TestSuite {
    const suite = new TestSuite('WeddingGuestQHeads（婚禮賓客 Q 頭素材）');
    suite.test('四位賓客都有 png 與 meta', () => {
        for (const g of GUESTS) {
            assert.isTrue(fs.existsSync(path.join(DIR, `${g}.png`)), `缺 ${g}.png`);
            assert.isTrue(fs.existsSync(path.join(DIR, `${g}.png.meta`)), `缺 ${g}.png.meta`);
        }
    });
    return suite;
}
