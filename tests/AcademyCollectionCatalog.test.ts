import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    buildAcademyCatalogDefs,
    planAcademyCatalogUnlocks,
    type AcademyCatalogConfig,
} from '../assets/scripts/shared/collection/AcademyCollectionCatalog';
import { EMPTY_COLLECTION_STATE, type CollectionStateV1 } from '../assets/scripts/shared/collection/CollectionRules';
import { TestSuite } from './TestRunner';

const ROOT = path.join(__dirname, '..', 'assets', 'resources');
const readJson = (p: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const CONFIG = readJson('data/academy-collection-catalog.json') as AcademyCatalogConfig;
const SOURCES = {
    originIds: Object.keys(readJson('data/academy-origin-talents.json').origins),
    chainSegmentIds: readJson('data/academy-event-chains.json').chains.flatMap((c: any) => c.segments.map((s: any) => s.id)),
    outingEventIds: readJson('data/academy-outing-events.json').outingEvents.map((e: any) => e.id),
};
const DEFS = buildAcademyCatalogDefs(CONFIG, SOURCES);
const byId = (id: string) => DEFS.find((d) => d.collectionId === id)!;

export function createAcademyCollectionCatalogSuite(): TestSuite {
    const suite = new TestSuite('AcademyCollectionCatalog');

    suite.test('四類圖鑑都建成全域、無階梯分類，條目數正確', () => {
        assert.equal(DEFS.length, 4);
        assert.ok(DEFS.every((d) => d.scope === 'global' && d.tiers.length === 0));
        assert.equal(byId('collection.academy.grade').entries.length, 4);
        assert.equal(byId('collection.academy.origin').entries.length, SOURCES.originIds.length);
        assert.equal(byId('collection.academy.event').entries.length, SOURCES.chainSegmentIds.length + SOURCES.outingEventIds.length);
        assert.equal(byId('collection.academy.factor').entries.length, 6 * 3);
        for (const d of DEFS) assert.equal(new Set(d.entries.map((e) => e.entryId)).size, d.entries.length, `${d.collectionId} 條目不可重複`);
    });

    suite.test('結業：評級與出身解鎖；沒結業不寫入', () => {
        assert.deepEqual(planAcademyCatalogUnlocks(EMPTY_COLLECTION_STATE, CONFIG, DEFS, {}), []);
        const w = planAcademyCatalogUnlocks(EMPTY_COLLECTION_STATE, CONFIG, DEFS, { grade: 'S', originId: 'orphan' });
        assert.deepEqual(w.map((x) => x.entryId), ['grade.S', 'origin.orphan']);
        assert.ok(w.every((x) => x.subject === null));
    });

    suite.test('事件與因子：遇到才解鎖，未知條目與不在範圍的星數略過', () => {
        const w = planAcademyCatalogUnlocks(EMPTY_COLLECTION_STATE, CONFIG, DEFS, {
            chainSegmentIds: ['CAT_1', 'NO_SUCH'],
            outingEventIds: ['spring_01'],
            factors: [{ color: 'blue', key: 'str', stars: 4 }, { color: 'red', key: 'lifespan', stars: 1 }],
        });
        assert.deepEqual(w.map((x) => x.entryId), ['event.chain.CAT_1', 'event.outing.spring_01', 'factor.blue.str.4']);
    });

    suite.test('冪等：已解鎖不重寫，同批重複只寫一次', () => {
        const state: CollectionStateV1 = { unlocked: { 'collection.academy.grade': ['grade.S'] }, claimed: {} };
        const w = planAcademyCatalogUnlocks(state, CONFIG, DEFS, { grade: 'S', originId: 'reborn', factors: [
            { color: 'red', key: 'lifespan', stars: 5 }, { color: 'red', key: 'lifespan', stars: 5 },
        ] });
        assert.deepEqual(w.map((x) => x.entryId), ['origin.reborn', 'factor.red.lifespan.5']);
    });

    suite.test('設定檔的 nameKey／hintKey 四語系都有文案', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readJson(`i18n/parts/ACADCOL.${lang}.json`);
            for (const c of CONFIG.categories) {
                for (const key of [c.nameKey, c.hintKey]) assert.ok(typeof dict[key] === 'string' && dict[key].length > 0, `${lang} 缺 ${key}`);
            }
            assert.ok(!/\bAI\b|系統|系统/.test(Object.values(dict).join('')), `${lang} 不可出現 AI／系統`);
        }
    });

    return suite;
}
