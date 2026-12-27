// @spec-source → 伺服器B級存檔與重演規格書（doc_spec_1654）第 3 章；PROG-2-12610
/**
 * BSaveSlicer.test.ts — 存檔切成 B 級分片與雜湊（TC-SRV-BSAVE-01、02）。
 *
 * 鎖住：
 * - 名冊每位武將一片 `roster:<id>`，其餘欄位依第 3.1 節表分到固定分片；每片都有雜湊。
 * - A 級欄位（gems、轉蛋保底）不在任何分片；C 級欄位（設定、savedAt…）也不在。
 * - 擁有權表第一版全部 mirror（還沒有重演器）。
 * - split 後 merge 回到原快照；雜湊與欄位順序無關、內容一變就變。
 */
import { assert, TestSuite } from './TestRunner';
import {
    B_FIXED_SLICES, bSliceHash, bSliceOwnership, mergeBSave, splitBSave,
} from '../assets/scripts/shared/api/BSaveSlicer';
import { findAuthorityField } from '../assets/scripts/shared/api/ServerProtocol';

const same = (expected: unknown, actual: unknown, msg?: string): void => assert.equals(JSON.stringify(expected), JSON.stringify(actual), msg);

function sample(): Record<string, unknown> {
    return {
        schemaVersion: 3,
        savedAt: 1_700_000_000_000,
        gameTime: { year: 8, season: 1 },
        roster: [
            { id: 'guan-yu', str: 90, skills: ['a'] },
            { id: 'zhang-fei', str: 88, skills: [] },
        ],
        nurture: { generalId: 'guan-yu', step: 3 },
        academy: { records: [1, 2] },
        questState: { active: ['q1'] },
        inventory: { potion: 2 },
        itemMeta: { seq: 5 },
        collectionState: { unlocked: ['c1'] },
        rewardMeta: { v: 1, seq: 2, grants: [] },
        gachaWallet: { gems: 999, bronze: 10 },
        gachaPity: { GENERAL: 30 },
        favoriteGeneralIds: ['guan-yu'],
    };
}

export function createBSaveSlicerSuite(): TestSuite {
    const suite = new TestSuite('BSaveSlicer (存檔切成 B 級分片)');

    suite.test('TC-SRV-BSAVE-01：名冊每位武將一片、固定分片照表切，每片都有雜湊', () => {
        const { slices } = splitBSave(sample());
        const keys = slices.map((s) => s.key).sort();
        assert.isTrue(keys.indexOf('roster:guan-yu') >= 0 && keys.indexOf('roster:zhang-fei') >= 0, '名冊每位武將一片');
        for (const k of ['nurture', 'quests', 'inventory', 'collection', 'reward_meta']) assert.isTrue(keys.indexOf(k) >= 0, `要有 ${k}`);
        assert.isTrue(keys.indexOf('story') < 0, '存檔沒有的欄位不切空分片');
        for (const s of slices) assert.isTrue(/^[0-9a-f]{64}$/.test(s.hash), `${s.key} 要有雜湊`);
        const nurture = slices.find((s) => s.key === 'nurture')!;
        same({ nurture: { generalId: 'guan-yu', step: 3 }, academy: { records: [1, 2] } }, nurture.data);
    });

    suite.test('TC-SRV-BSAVE-01：A 級與 C 級欄位不在任何分片', () => {
        const { slices } = splitBSave(sample());
        for (const s of slices) {
            assert.equals(undefined, findAuthorityField(s.data), `${s.key} 不得含 A 級欄位`);
            const json = JSON.stringify(s.data);
            for (const banned of ['gachaWallet', 'gachaPity', 'savedAt', 'favoriteGeneralIds']) {
                assert.isTrue(json.indexOf(banned) < 0, `${s.key} 不得含 ${banned}`);
            }
        }
        for (const fields of Object.values(B_FIXED_SLICES)) {
            assert.isTrue(fields.indexOf('gachaWallet') < 0 && fields.indexOf('gachaPity') < 0, '固定分片表不得列 A 級欄位');
        }
    });

    suite.test('擁有權：第一版全部 mirror（還沒有重演器）', () => {
        for (const s of splitBSave(sample()).slices) assert.equals('mirror', bSliceOwnership(s.key), s.key);
        assert.equals('mirror', bSliceOwnership('roster:anyone'));
    });

    suite.test('天下存檔：七個新欄位各自一片，rivals 也一片；全部 mirror（PROG-2-12713）', () => {
        const want: Record<string, string[]> = {
            world_cities: ['worldCities'], world_wars: ['worldWars'], world_pacts: ['worldPacts'],
            world_lord_plans: ['worldLordPlans'], world_officers: ['worldOfficers'], world_rulers: ['worldRulers'],
            academy_year: ['pendingAcademyYearSeasons'], rivals: ['rivals'],
        };
        for (const [key, fields] of Object.entries(want)) {
            same(fields, B_FIXED_SLICES[key], key);
            assert.equals('mirror', bSliceOwnership(key), key);
        }
        const snap = { ...sample(), worldCities: { c1: { ownerId: 'player', garrison: 10 } }, worldWars: [], pendingAcademyYearSeasons: 0, rivals: [{ id: 'cao' }] };
        const { slices } = splitBSave(snap);
        same({ worldCities: snap.worldCities }, slices.find((x) => x.key === 'world_cities')?.data);
        same({ worldWars: [] }, slices.find((x) => x.key === 'world_wars')?.data, '空陣列也要切出來');
        same({ pendingAcademyYearSeasons: 0 }, slices.find((x) => x.key === 'academy_year')?.data, '0 也要切出來');
        const { worldCities: _c, rivals: _r, ...base } = snap;
        const merged = mergeBSave(base, slices);
        same(snap.worldCities, merged.worldCities);
        same(snap.rivals, merged.rivals);
    });

    suite.test('TC-SRV-BSAVE-02：split 後 merge 回到原快照', () => {
        const snap = sample();
        const merged = mergeBSave(snap, splitBSave(snap).slices);
        same(snap, merged);
    });

    suite.test('merge：分片內容蓋過基底，名冊依 id 換掉單一武將、其他武將與 C 級欄位不動', () => {
        const base = sample();
        const changed = { key: 'roster:zhang-fei', data: { id: 'zhang-fei', str: 99, skills: ['b'] } };
        const merged = mergeBSave(base, [{ ...changed, hash: bSliceHash(changed.key, changed.data) }]) as { roster: Array<{ id: string; str: number }>; favoriteGeneralIds: string[] };
        assert.equals(99, merged.roster[1].str);
        assert.equals(90, merged.roster[0].str);
        same(['guan-yu'], merged.favoriteGeneralIds);
        assert.equals(88, ((base.roster as Array<{ str: number }>)[1]).str, '不改原物件');
    });

    suite.test('雜湊：與欄位順序無關、內容或分片鍵一變就變', () => {
        assert.equals(bSliceHash('nurture', { a: 1, b: [1, 2] }), bSliceHash('nurture', { b: [1, 2], a: 1 }));
        assert.isTrue(bSliceHash('nurture', { a: 1 }) !== bSliceHash('nurture', { a: 2 }));
        assert.isTrue(bSliceHash('nurture', { a: 1 }) !== bSliceHash('quests', { a: 1 }), '不同分片同內容雜湊不同');
    });

    return suite;
}
