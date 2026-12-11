/**
 * LifeGiftPreferenceCoverage.test.ts — 全部武將的送禮喜好覆蓋（PROG-2-11540）
 * 1. 每位武將（generals-base.json）在 life-profile.json 都有至少一項「喜歡」與一項「討厭」。
 * 2. 喜好與討厭引用的禮物 id 都存在於禮物清單（GIFT_CATALOG）。
 * 禮物清單 = 14 類送禮 tag（同 LifeSkillWorks.test.ts TC-LIFE-16）＋ profile 既有的 3 類（feather_fan／gambling／poetry）。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

const GIFT_CATALOG = new Set<string>([
    'tag_weapon', 'tag_document', 'tag_meat', 'tag_wine', 'tag_tea', 'tag_book', 'tag_music', 'tag_horse',
    'tag_food', 'tag_cloth', 'tag_craft', 'tag_toy', 'tag_material', 'tag_boat',
    'tag_feather_fan', 'tag_gambling', 'tag_poetry',
]);

/** generals-base 用連字號（cao-cao），life-profile 用底線（cao_cao）。 */
const toProfileId = (id: string): string => id.replace(/-/g, '_');

export function createLifeGiftPreferenceCoverageSuite(): TestSuite {
    const suite = new TestSuite('LifeGiftPreferenceCoverage (PROG-2-11540)');
    const profile = readJson('life-profile.json');
    const generals: Record<string, { likes?: string[]; dislikes?: string[] }> = profile.generals;
    const roster: Array<{ id: string }> = readJson('master/generals-base.json').data;

    suite.test('TC-GIFT-COV-01 全部武將都有至少一項喜歡、一項討厭的禮物', () => {
        const missing: string[] = [];
        for (const g of roster) {
            const pid = toProfileId(g.id);
            const entry = generals[pid];
            const likes = entry ? (entry.likes || []) : [];
            const dislikes = entry ? (entry.dislikes || []) : [];
            if (likes.length === 0 || dislikes.length === 0) missing.push(pid);
        }
        assert.isTrue(missing.length === 0, `缺喜好或討厭的武將：${missing.join(', ')}`);
    });

    suite.test('TC-GIFT-COV-02 喜好與討厭引用的禮物都存在於禮物清單', () => {
        const unknown: string[] = [];
        for (const id of Object.keys(generals)) {
            for (const tag of [...(generals[id].likes || []), ...(generals[id].dislikes || [])]) {
                if (!GIFT_CATALOG.has(tag)) unknown.push(`${id}:${tag}`);
            }
        }
        assert.isTrue(unknown.length === 0, `引用了不存在的禮物：${unknown.join(', ')}`);
    });

    return suite;
}
