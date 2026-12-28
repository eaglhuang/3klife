/** KeepsakeShelfData — 信物收藏庫 7 件：資料與文案一致、補記與不收回、經 COL 指令往返（不碰 cc） */
import { TestSuite, assert } from './TestRunner';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerCollectionCommands, type CollectionAuthority } from '../assets/scripts/core/api/localserver/CollectionCommands';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import { EMPTY_COLLECTION_STATE, type CollectionStateV1 } from '../assets/scripts/shared/collection/CollectionRules';
import {
    KEEPSAKE_SHELF_ID, SHELF, keepsakeShelfCollectionDefs, ownedNow, planShelfSync, shownIds, type KeepsakeFacts,
} from '../assets/scripts/shared/collection/KeepsakeShelfData';
import requestJson from '../i18n-requests/dc-44-keepsake-shelf.json';
import shelfJson from '../assets/resources/data/keepsake-shelf.provisional.json';

const NONE: KeepsakeFacts = { anyWin: false, sworn: false, grade: null, outing: false, worked: false, traded: false };
const ALL: KeepsakeFacts = { anyWin: true, sworn: true, grade: 'S', outing: true, worked: true, traded: true };

export function createKeepsakeShelfDataSuite(): TestSuite {
    const suite = new TestSuite('KeepsakeShelfData (信物收藏 7 件的資料與補記)');

    suite.test('清單只有 7 件，且每件都有取得條件（全部成立時 7 件全得）', () => {
        assert.equals(SHELF.length, 7);
        assert.equals(ownedNow(ALL).length, 7);
        assert.equals(ownedNow(NONE).length, 0);
        assert.equals((shelfJson as { items: unknown[] }).items.length, 7);
    });

    suite.test('文案：申請檔每個件名、取得方式、來歷句都有且與資料檔的繁中一致', () => {
        const reqs = (requestJson as { requests: { key: string; zhTW: string }[] }).requests;
        for (const it of (shelfJson as { items: { nameKey: string; nameZh: string; howKey: string; howZh: string; storyKey: string; storyZh: string }[] }).items) {
            for (const [k, v] of [[it.nameKey, it.nameZh], [it.howKey, it.howZh], [it.storyKey, it.storyZh]]) {
                const hit = reqs.find((r) => r.key === k);
                assert.equals(hit ? hit.zhTW : '', v, k);
            }
        }
    });

    suite.test('補記：舊存檔第一次進大廳，現有紀錄推得出的件照寫；已在收藏的不重寫', () => {
        assert.equals(planShelfSync(ALL, []).length, 7);
        assert.equals(planShelfSync(ALL, SHELF.map((s) => s.id)).length, 0);
        assert.equals(planShelfSync(NONE, []).length, 0);
    });

    suite.test('不收回：收藏裡拿過的件，紀錄變了仍顯示為已得，也不會被移除', () => {
        const shown = shownIds(NONE, ['first_win']);
        assert.isTrue(shown.has('first_win'));
        assert.equals(shown.size, 1);
        assert.equals(planShelfSync(NONE, ['first_win']).length, 0);
    });

    suite.test('分類定義：單一主冊、7 個條目、沒有獎勵階梯', () => {
        const defs = keepsakeShelfCollectionDefs();
        assert.equals(defs.length, 1);
        assert.equals(defs[0].collectionId, KEEPSAKE_SHELF_ID);
        assert.equals(defs[0].entries.length, 7);
        assert.isTrue(defs[0].tiers.every((t) => t.rewardId === ''));
    });

    suite.test('往返：補記寫進既有 COL 收藏，讀回 7 件；再補記冪等', async () => {
        let state: CollectionStateV1 = EMPTY_COLLECTION_STATE;
        const authority: CollectionAuthority = { state: () => state, setState: (s) => { state = s; } };
        const adapter = new LocalApiAdapter({ now: () => 1 });
        registerCollectionCommands(adapter, () => ({ authority, config: { schema: 'collection-def.v1', collections: keepsakeShelfCollectionDefs() } }));
        for (const w of planShelfSync(ALL, [])) {
            const r = await adapter.cmd('collection.unlock', { ...w });
            assert.isTrue(!isApiFail(r));
        }
        const got = await adapter.query('collection.get', { collectionId: KEEPSAKE_SHELF_ID });
        assert.isTrue(!isApiFail(got));
        const entries = (got as unknown as { result: { entries: { entryId: string; unlocked: boolean }[] } }).result.entries;
        assert.equals(entries.filter((e) => e.unlocked).length, 7);
        const collected = entries.filter((e) => e.unlocked).map((e) => e.entryId);
        assert.equals(planShelfSync(NONE, collected).length, 0);
    });

    return suite;
}
