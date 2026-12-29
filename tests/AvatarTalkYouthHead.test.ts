/**
 * AvatarTalkYouthHead.test.ts — 點頭像說話的小 Q 頭：少年身分由呼叫端明確帶入（issue 5478）
 *
 * 鎖住：帶 youth 旗標取少年圖、沒帶取原圖（成年）；同一位武將先帶後不帶，快取不串用；
 * 泡泡與頭像來源檔不再用全域判定（isFirstYearReworkOn）決定換圖。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { avatarTalkHeadKey, loadAvatarTalkHead } from '../assets/scripts/core/systems/AvatarTalkHeadSource';

export function createAvatarTalkYouthHeadSuite(): TestSuite {
    const suite = new TestSuite('AvatarTalkYouthHead (點頭像少年圖 issue 5478)');

    const calls: string[] = [];
    const loaders = {
        youth: async (id: string) => { calls.push(`youth:${id}`); return `Y-${id}`; },
        adult: async (id: string) => { calls.push(`adult:${id}`); return `A-${id}`; },
    };

    suite.test('帶少年旗標 → 取少年圖，不取成年圖', async () => {
        calls.length = 0;
        const frame = await loadAvatarTalkHead('zhao-yun', true, loaders);
        assert.equals('Y-zhao-yun', frame);
        assert.equals('youth:zhao-yun', calls.join(','));
    });

    suite.test('沒帶旗標 → 取原本成年頭像（行為與原來相同）', async () => {
        calls.length = 0;
        const frame = await loadAvatarTalkHead('zhao-yun', false, loaders);
        assert.equals('A-zhao-yun', frame);
        assert.equals('adult:zhao-yun', calls.join(','));
    });

    suite.test('非少年武將帶旗標也照樣交給少年來源（由少年來源自己回 null）', async () => {
        calls.length = 0;
        await loadAvatarTalkHead('lu-bu', true, loaders);
        assert.equals('youth:lu-bu', calls.join(','));
    });

    suite.test('快取鍵：同一武將少年與成年分開，不串用', () => {
        assert.isTrue(avatarTalkHeadKey('zhao-yun', true) !== avatarTalkHeadKey('zhao-yun', false), '少年與成年的快取鍵必須不同');
        assert.equals(avatarTalkHeadKey('zhao-yun', false), avatarTalkHeadKey('zhao-yun', false), '同身分鍵要穩定');
    });

    suite.test('先帶後不帶：快取只保留對應身分，後者仍取成年圖', async () => {
        const cache = new Map<string, string>();
        const get = async (id: string, youth: boolean): Promise<string | null> => {
            const key = avatarTalkHeadKey(id, youth);
            if (cache.has(key)) return cache.get(key) ?? null;
            const frame = await loadAvatarTalkHead(id, youth, loaders);
            if (frame) cache.set(key, frame);
            return frame;
        };
        assert.equals('Y-guo-jia', await get('guo-jia', true));
        assert.equals('A-guo-jia', await get('guo-jia', false), '先帶少年後，不帶旗標仍要拿成年圖');
        assert.equals('Y-guo-jia', await get('guo-jia', true), '少年快取仍在');
    });

    suite.test('泡泡與頭像來源不再有全域少年判定', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/core/AvatarTalkBubble.ts'), 'utf8');
        assert.isTrue(!src.includes('isFirstYearReworkOn') && !src.includes('isOpeningYouth'), '泡泡不應再用全域判定換少年圖');
        assert.isTrue(src.includes('loadAvatarTalkHead(generalId, youth') && src.includes('youth: borrowYouthOpeningPortrait'), '泡泡應依呼叫端帶入的 youth 取少年圖');
    });

    return suite;
}
