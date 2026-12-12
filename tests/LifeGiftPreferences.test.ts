/**
 * LifeGiftPreferences.test.ts — 送禮新詞的武將喜好覆蓋（PROG-2-11361）
 * 每個新送禮詞（tag_food／tag_cloth／tag_craft／tag_toy／tag_material／tag_boat）至少 8 位武將喜歡、2 位武將討厭。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

const NEW_GIFT_TAGS = ['tag_food', 'tag_cloth', 'tag_craft', 'tag_toy', 'tag_material', 'tag_boat'];

export function createLifeGiftPreferencesSuite(): TestSuite {
    const suite = new TestSuite('LifeGiftPreferences (PROG-2-11361)');
    const profile = readJson('life-profile.json');
    const generals: Record<string, { likes?: string[]; dislikes?: string[] }> = profile.generals;

    suite.test('TC-GIFT-PREF-01 新送禮詞每個至少 8 位武將喜歡、2 位武將討厭', () => {
        for (const tag of NEW_GIFT_TAGS) {
            const likes = Object.keys(generals).filter((id) => (generals[id].likes || []).includes(tag)).length;
            const dislikes = Object.keys(generals).filter((id) => (generals[id].dislikes || []).includes(tag)).length;
            assert.isTrue(likes >= 8, `${tag} 喜歡的武將不足 8 位：${likes}`);
            assert.isTrue(dislikes >= 2, `${tag} 討厭的武將不足 2 位：${dislikes}`);
        }
    });

    suite.test('TC-GIFT-PREF-02 武將不可同時喜歡與討厭同一送禮詞', () => {
        for (const id of Object.keys(generals)) {
            const likes = generals[id].likes || [];
            const dislikes = generals[id].dislikes || [];
            for (const t of likes) assert.isTrue(!dislikes.includes(t), `${id} 同時喜歡與討厭 ${t}`);
        }
    });

    return suite;
}
