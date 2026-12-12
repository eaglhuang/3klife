import { loadFamilyArtRules, recordBirthFamilyArt, activateFamilyArt, queryFamilyArt } from '../assets/scripts/core/systems/LineageFamilyArtRecord';
import { resolveInheritedFamilyArt } from '../assets/scripts/core/systems/LineageInheritedArt';
import { loadDefaultArtConfig } from '../assets/scripts/core/systems/LineageDefaultArt';
import { DEFAULT_SHARED_ART_MUL } from '../assets/scripts/core/systems/LineageCompatAndArtModel';
import { LINEAGE_SAVE_DEFAULT, normalizeLineageSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import rulesRaw from '../assets/resources/data/lineage-family-art-rules.json';
import defaultArtRaw from '../assets/resources/data/family-default-art.json';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('LineageFamilyArtRecord');

const rules = loadFamilyArtRules(rulesRaw);

suite.test('規則 JSON 載入：maxCount=1、tier=1、sharedMul 與程式預設一致', () => {
    assert.equals(rules.maxCount, 1);
    assert.equals(rules.tier, 1);
    assert.equals(rules.sharedMul, DEFAULT_SHARED_ART_MUL);
});

suite.test('規則載入缺欄位或數值錯誤一律拋錯（fail-fast）', () => {
    assert.throws(() => loadFamilyArtRules(null), '非物件應丟錯');
    assert.throws(() => loadFamilyArtRules({}), '缺 innateArt 應丟錯');
    assert.throws(() => loadFamilyArtRules({ innateArt: { maxCount: 2, tier: 1, sharedMul: 2 } }), 'maxCount 非 1 應丟錯');
    assert.throws(() => loadFamilyArtRules({ innateArt: { maxCount: 1, tier: 2, sharedMul: 2 } }), 'tier 非 1 應丟錯');
    assert.throws(() => loadFamilyArtRules({ innateArt: { maxCount: 1, tier: 1, sharedMul: 0 } }), 'sharedMul 非正數應丟錯');
});

const config = loadDefaultArtConfig(defaultArtRaw);
const statsOf = (id: string) => (id === 'zhao_yun' ? { str: 90, int: 40 } : { str: 20, int: 95 });

suite.test('親生子出生：寫入一筆 1 階紀錄，記下父母與出生年，未生效', () => {
    const grant = resolveInheritedFamilyArt({
        origin: 'biological',
        fatherId: 'zhao_yun',
        motherId: 'zhuge',
        fatherPool: ['art_a'],
        motherPool: ['art_a', 'art_b'],
        defaultArtConfig: config,
        statsOf,
        sharedMul: rules.sharedMul,
        rng: () => 0,
    });
    const next = recordBirthFamilyArt(undefined, { childId: 'kid_1', year: 3, grant });
    const rec = queryFamilyArt(next, 'kid_1');
    assert.isTrue(rec !== undefined, '應有紀錄');
    assert.equals(rec!.artId, grant!.artId);
    assert.equals(rec!.tier, 1);
    assert.equals(rec!.grantedYear, 3);
    assert.equals(rec!.activated, false);
    assert.equals(JSON.stringify(rec!.fromParentIds), JSON.stringify(grant!.fromParentIds));
});

suite.test('孤兒與再育體（grant 為 null）不寫入', () => {
    const next = recordBirthFamilyArt(undefined, { childId: 'orphan_1', year: 2, grant: null });
    assert.equals(JSON.stringify(next.familyArt), '{}');
    assert.isTrue(queryFamilyArt(next, 'orphan_1') === undefined);
});

suite.test('同一孩子重複寫入不重抽：沿用第一次的紀錄', () => {
    const first = recordBirthFamilyArt(undefined, {
        childId: 'kid_2', year: 3, grant: { artId: 'art_x', tier: 1, fromParentIds: ['p1'] },
    });
    const second = recordBirthFamilyArt(first, {
        childId: 'kid_2', year: 4, grant: { artId: 'art_y', tier: 1, fromParentIds: ['p2'] },
    });
    assert.equals(queryFamilyArt(second, 'kid_2')!.artId, 'art_x');
    assert.equals(queryFamilyArt(second, 'kid_2')!.grantedYear, 3);
});

suite.test('開蒙完成才生效；重複生效不改變結果；無紀錄時不新增', () => {
    const born = recordBirthFamilyArt(undefined, {
        childId: 'kid_3', year: 3, grant: { artId: 'art_z', tier: 1, fromParentIds: [] },
    });
    const active = activateFamilyArt(born, 'kid_3');
    assert.equals(queryFamilyArt(active, 'kid_3')!.activated, true);
    const again = activateFamilyArt(active, 'kid_3');
    assert.equals(JSON.stringify(again.familyArt), JSON.stringify(active.familyArt));
    const none = activateFamilyArt(born, 'nobody');
    assert.equals(JSON.stringify(none.familyArt), JSON.stringify(born.familyArt));
});

suite.test('寫入與生效不改動傳入的存檔物件（純函式）', () => {
    const before = recordBirthFamilyArt(undefined, {
        childId: 'kid_4', year: 3, grant: { artId: 'art_q', tier: 1, fromParentIds: [] },
    });
    const snapshot = JSON.stringify(before);
    activateFamilyArt(before, 'kid_4');
    assert.equals(JSON.stringify(before), snapshot);
});

suite.test('舊存檔缺 familyArt 鍵：讀回為空表，不拋錯', () => {
    const legacy = { kaimeng: {}, kaimengByYear: {}, teachLifetime: {}, teachByYear: {} };
    assert.equals(JSON.stringify(normalizeLineageSlice(legacy).familyArt), '{}');
    assert.equals(JSON.stringify(normalizeLineageSlice(undefined).familyArt), '{}');
    assert.equals(JSON.stringify(LINEAGE_SAVE_DEFAULT.familyArt), '{}');
    assert.isTrue(queryFamilyArt(legacy, 'kid_1') === undefined);
});

suite.test('損壞的單筆紀錄被丟棄，其餘保留', () => {
    const raw = {
        familyArt: {
            good: { childId: 'good', artId: 'art_ok', tier: 1, fromParentIds: ['a'], grantedYear: 3, activated: true },
            badTier: { childId: 'bad', artId: 'art_bad', tier: 2, fromParentIds: [], grantedYear: 3, activated: false },
            badParents: { childId: 'bad2', artId: 'art_bad', tier: 1, fromParentIds: 'a', grantedYear: 3, activated: false },
            nullRec: null,
        },
    };
    const slice = normalizeLineageSlice(raw);
    assert.equals(Object.keys(slice.familyArt).join(','), 'good');
    assert.equals(queryFamilyArt(raw, 'good')!.activated, true);
});

export function createLineageFamilyArtRecordSuite(): TestSuite {
    return suite;
}
