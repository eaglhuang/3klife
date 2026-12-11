/**
 * LineageFamilyArtWiring — 家學奧義接線與存檔往返（PROG-2-11349）
 *
 * 鎖住：
 * - 季推進出生的親生子寫入一筆家學奧義紀錄（一孩子一筆、不重抽）；孤兒、非本季出生、年齡過大者不寫；
 * - 開蒙禮執行成功後該孩子的家學奧義 activated 轉 true；
 * - 存檔（lineage 分區）JSON 往返後，出生紀錄與生效狀態讀回一致。
 */
import { TestSuite, assert } from './TestRunner';
import { recordNewbornFamilyArts, type BirthArtCandidate } from '../assets/scripts/core/systems/LineageBirthArtWiring';
import { queryFamilyArt } from '../assets/scripts/core/systems/LineageFamilyArtRecord';
import type { KaimengMentorProfile, KaimengPerformInput } from '../assets/scripts/core/services/KaimengRiteService';
import { performKaimengWithFamilyArt } from '../assets/scripts/core/services/KaimengRiteWithArt';
import { SHARED_BASE_SAVE_KEYS, normalizeLineageSlice, type LineageSaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { MemorySaveSlicePort } from '../assets/scripts/core/shared-base/SharedBaseLocalAdapters';

function roundTrip<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function sampleRoster(): BirthArtCandidate[] {
    return [
        { id: 'zhao_yun', str: 90, int: 40, lea: 30, pol: 20, cha: 50, luk: 10 },
        { id: 'zhuge', str: 20, int: 95, lea: 60, pol: 70, cha: 40, luk: 30 },
        { id: 'kid_1', age: 0, fatherId: 'zhao_yun', motherId: 'zhuge' },
        { id: 'orph_1', age: 0, fatherId: null, motherId: null },
        { id: 'older', age: 5, fatherId: 'zhao_yun', motherId: 'zhuge' },
    ];
}

function mentor(id: string, gender: 'male' | 'female'): KaimengMentorProfile {
    return { id, gender, friendLv: 3, name: id, shimenId: `shimen-${id}`, shimenName: `門${id}` };
}

function performInput(childId: string): KaimengPerformInput {
    return {
        childId,
        year: 210,
        mentorA: mentor('m1', 'male'),
        mentorB: mentor('f1', 'female'),
        roster: [
            { id: 'm1', gender: 'male', available: true },
            { id: 'f1', gender: 'female', available: true },
        ],
        childSurname: '趙',
        childGivenName: '雲',
        childAge: 12,
        chosenSide: 'A',
        policy: 'steady',
        compatSymbol: '○',
    };
}

export function createLineageFamilyArtWiringSuite(): TestSuite {
    const suite = new TestSuite('LineageFamilyArtWiring (家學奧義接線 PROG-2-11349)');

    suite.test('季推進出生：親生子寫入一筆 1 階紀錄，記父母與出生年，未生效', () => {
        const slice = recordNewbornFamilyArts(undefined, sampleRoster(), ['zhuge'], 210);
        const rec = queryFamilyArt(slice, 'kid_1');
        assert.isTrue(rec !== undefined);
        assert.equals(1, rec!.tier);
        assert.equals(210, rec!.grantedYear);
        assert.equals(false, rec!.activated);
        assert.isTrue(rec!.fromParentIds.length >= 1);
    });

    suite.test('孤兒、非本季出生、年齡過大者不寫入', () => {
        const slice = recordNewbornFamilyArts(undefined, sampleRoster(), ['zhuge'], 210);
        assert.equals(undefined, queryFamilyArt(slice, 'orph_1'));
        assert.equals(undefined, queryFamilyArt(slice, 'older'));
        assert.equals(1, Object.keys(slice.familyArt).length);
    });

    suite.test('同一孩子不重抽：再次結算時沿用既有紀錄，奧義不變', () => {
        const first = recordNewbornFamilyArts(undefined, sampleRoster(), ['zhuge'], 210);
        const changed = sampleRoster().map((g) => (g.id === 'zhao_yun' ? { ...g, str: 1, int: 99 } : g));
        const second = recordNewbornFamilyArts(first, changed, ['zhuge'], 211);
        assert.equals(JSON.stringify(first.familyArt), JSON.stringify(second.familyArt));
    });

    suite.test('沒有本季出生（空名單）時原樣回傳正規化分區', () => {
        const slice = recordNewbornFamilyArts(undefined, sampleRoster(), [], 210);
        assert.equals(JSON.stringify(normalizeLineageSlice(undefined)), JSON.stringify(slice));
    });

    suite.test('開蒙禮成功：該孩子家學奧義 activated 為 true，其他紀錄不動', () => {
        const port = new MemorySaveSlicePort();
        const born = recordNewbornFamilyArts(undefined, sampleRoster(), ['zhuge'], 210);
        port.write(SHARED_BASE_SAVE_KEYS.lineage, born);
        const result = performKaimengWithFamilyArt(performInput('kid_1'), port);
        assert.isTrue(result.ok);
        const after = normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage));
        assert.equals(true, queryFamilyArt(after, 'kid_1')!.activated);
        assert.equals(born.familyArt['kid_1'].artId, after.familyArt['kid_1'].artId);
    });

    suite.test('存檔往返：出生紀錄與生效狀態經 JSON 讀回一致', () => {
        const port = new MemorySaveSlicePort();
        port.write(SHARED_BASE_SAVE_KEYS.lineage, recordNewbornFamilyArts(undefined, sampleRoster(), ['zhuge'], 210));
        assert.isTrue(performKaimengWithFamilyArt(performInput('kid_1'), port).ok);
        const stored = roundTrip(port.read<LineageSaveSlice>(SHARED_BASE_SAVE_KEYS.lineage));
        const restored = normalizeLineageSlice(stored);
        assert.equals(JSON.stringify(normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage))), JSON.stringify(restored));
        assert.equals(true, queryFamilyArt(restored, 'kid_1')!.activated);
        assert.equals(210, queryFamilyArt(restored, 'kid_1')!.grantedYear);
    });

    suite.test('舊檔缺 familyArt 鍵：讀回空表，開蒙仍可完成且不報錯', () => {
        const port = new MemorySaveSlicePort();
        const legacy = { kaimeng: {}, kaimengByYear: {}, teachLifetime: {}, teachByYear: {} };
        port.write(SHARED_BASE_SAVE_KEYS.lineage, roundTrip(legacy));
        assert.isTrue(performKaimengWithFamilyArt(performInput('kid_9'), port).ok);
        const restored = normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage));
        assert.equals(0, Object.keys(restored.familyArt).length);
    });

    return suite;
}
