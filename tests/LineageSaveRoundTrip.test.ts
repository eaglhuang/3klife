/**
 * LineageSaveRoundTrip — 傳承相關存檔整體往返（PROG-2-11047）
 *
 * 鎖住：
 * - shared-base lineage 分區（開蒙配對、傳承次數）經 MemorySaveSlicePort 存出、JSON 往返後讀回一致；
 * - 傳承師配對由讀回的開蒙紀錄還原，舊紀錄缺欄位回未配對、不拋錯；
 * - 名冊 ViewModel 由讀回的分區組裝（傳承師格、名師稱號）；
 * - 名師稱號門檻與豁免次數在往返後不變；
 * - PlayerSaveService 傳承欄位（lineageQueue、各種 probe、clanHall）存檔後讀回一致；
 * - 舊檔缺傳承欄位、欄位型別錯誤時讀回預設值，不報錯；
 * - lineage 分區經 PlayerSaveService 真實落地（PROG-2-11054）：存檔→讀檔一致，全空不寫入，舊檔缺鍵讀回預設。
 */
import { TestSuite, assert } from './TestRunner';
import {
    PlayerSaveService,
    createPlayerSaveSnapshot,
    validatePlayerSaveSnapshot,
    type PlayerSaveSnapshot,
} from '../assets/scripts/core/services/PlayerSaveService';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';
import type { LineageMilestone } from '../assets/scripts/core/systems/LineageMilestones';
import {
    LINEAGE_SAVE_DEFAULT,
    SHARED_BASE_SAVE_KEYS,
    normalizeLineageSlice,
    type LineageKaimengRecord,
    type LineageSaveSlice,
} from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { MemorySaveSlicePort } from '../assets/scripts/core/shared-base/SharedBaseLocalAdapters';
import { queryKaimengRecord } from '../assets/scripts/core/services/KaimengRiteService';
import {
    buildLineageTreePageViewModel,
    lineageTreeInputFromGeneral,
    readLineageMentorPair,
    type LineageTreePersonInput,
} from '../assets/scripts/core/systems/LineageTreePageModel';
import {
    resolveLifetimeTeacherTitle,
    resolveTeacherTitle,
    type LifetimeTeachRecord,
} from '../assets/scripts/core/systems/LineageTitles';

function roundTrip<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function kaimengRecord(childId: string, mentorAId: string, mentorBId: string, chosenMentorId: string): LineageKaimengRecord {
    return {
        childId,
        year: 210,
        mentorAId,
        mentorBId,
        chosenMentorId,
        chosenSide: chosenMentorId === mentorAId ? 'A' : 'B',
        policy: 'steady',
        chosenShimenId: null,
    };
}

function sliceWithPairing(): LineageSaveSlice {
    return {
        kaimeng: { 'child-a': kaimengRecord('child-a', 'm-zhang', 'm-cai', 'm-zhang') },
        familyArt: {},
        kaimengByYear: { '210': 1 },
        teachLifetime: { 'm-zhang': 5, 'm-cai': 15 },
        teachByYear: { 'm-zhang|210': 1 },
    };
}

/** 名冊查表：傳承師的累計被傳承次數取自存檔分區（與 UI 組裝的接法一致）。 */
function rosterLookup(slice: LineageSaveSlice): (id: string) => LineageTreePersonInput | null {
    const people: Record<string, LineageTreePersonInput> = {
        'm-zhang': { id: 'm-zhang', name: '張遼', gender: 'male', familyArtName: '武藝奧義' },
        'm-cai': { id: 'm-cai', name: '蔡琰', gender: 'female', isSpousePair: true },
    };
    return (id: string) => {
        const person = people[id];
        if (!person) return null;
        return { ...person, taughtCount: slice.teachLifetime[id] ?? 0 };
    };
}

export function createLineageSaveRoundTripSuite(): TestSuite {
    const suite = new TestSuite('LineageSaveRoundTrip (傳承存檔往返 PROG-2-11047)');

    suite.test('lineage 分區存出、JSON 往返後讀回與寫入一致', () => {
        const port = new MemorySaveSlicePort();
        const original = sliceWithPairing();
        port.write(SHARED_BASE_SAVE_KEYS.lineage, original);
        const stored = roundTrip(port.read<LineageSaveSlice>(SHARED_BASE_SAVE_KEYS.lineage));
        const restored = normalizeLineageSlice(stored);
        assert.equals(JSON.stringify(original), JSON.stringify(restored));
    });

    suite.test('傳承師配對由讀回的開蒙紀錄還原（mentorA、mentorB 順序保留）', () => {
        const port = new MemorySaveSlicePort();
        port.write(SHARED_BASE_SAVE_KEYS.lineage, roundTrip(sliceWithPairing()));
        const pair = readLineageMentorPair(queryKaimengRecord(port, 'child-a'));
        assert.isTrue(pair !== null);
        assert.equals('m-zhang', pair!.mentorAId);
        assert.equals('m-cai', pair!.mentorBId);
    });

    suite.test('舊檔缺 lineage 分區：讀回預設空表，查無紀錄與配對皆為空，不拋錯', () => {
        const port = new MemorySaveSlicePort();
        const restored = normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage));
        assert.equals(JSON.stringify(LINEAGE_SAVE_DEFAULT), JSON.stringify(restored));
        assert.equals(undefined, queryKaimengRecord(port, 'child-a'));
        assert.equals(null, readLineageMentorPair(queryKaimengRecord(port, 'child-a')));
    });

    suite.test('分區內型別錯誤的欄位被丟棄或回預設，不拋錯', () => {
        const junk = {
            kaimeng: { 'child-x': { year: 210 }, 'child-y': 'bad' },
            kaimengByYear: { '210': 'x', '211': -1, '212': 2 },
            teachLifetime: null,
            teachByYear: 'x',
        };
        const restored = normalizeLineageSlice(roundTrip(junk));
        assert.equals(0, Object.keys(restored.kaimeng).length);
        assert.equals(JSON.stringify({ '212': 2 }), JSON.stringify(restored.kaimengByYear));
        assert.equals(JSON.stringify({}), JSON.stringify(restored.teachLifetime));
        assert.equals(JSON.stringify({}), JSON.stringify(restored.teachByYear));
    });

    suite.test('舊開蒙紀錄缺 mentor 欄位：保留紀錄，配對讀為未配對；兩位相同也視為未配對', () => {
        const legacyRecord = { childId: 'child-a', year: 210, chosenMentorId: 'm-zhang' };
        const port = new MemorySaveSlicePort();
        port.write(SHARED_BASE_SAVE_KEYS.lineage, roundTrip({ kaimeng: { 'child-a': legacyRecord } }));
        const record = queryKaimengRecord(port, 'child-a');
        assert.isTrue(record !== undefined);
        assert.equals(null, readLineageMentorPair(record));
        assert.equals(null, readLineageMentorPair({ mentorAId: 'm-zhang', mentorBId: 'm-zhang' }));
    });

    suite.test('名冊 ViewModel 由讀回的分區組裝：本人、兩位傳承師與名師稱號', () => {
        const port = new MemorySaveSlicePort();
        port.write(SHARED_BASE_SAVE_KEYS.lineage, roundTrip(sliceWithPairing()));
        const slice = normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage));
        const input = lineageTreeInputFromGeneral(
            { id: 'child-a', name: '趙小機', gender: 'male' },
            { kaimengRecord: slice.kaimeng['child-a'], lookupPerson: rosterLookup(slice) },
        );
        const vm = buildLineageTreePageViewModel(input);
        assert.equals('child-a', vm.cells[0].id!);
        assert.equals('m-zhang', vm.cells[1].id!);
        assert.equals('m-cai', vm.cells[2].id!);
        assert.equals('lineage.tree.title.famous', vm.cells[1].title!.key);
        assert.equals('lineage.tree.title.grandmaster', vm.cells[2].title!.key);
        assert.equals('lineage.familyArt.name', vm.cells[1].summary.key);
        assert.equals('lineage.tree.spousePair', vm.cells[2].summary.key);
        assert.equals(null, vm.pickHint);
    });

    suite.test('名冊缺一位傳承師時，該格維持空格，另一位仍正常填入', () => {
        const port = new MemorySaveSlicePort();
        port.write(SHARED_BASE_SAVE_KEYS.lineage, roundTrip(sliceWithPairing()));
        const slice = normalizeLineageSlice(port.read(SHARED_BASE_SAVE_KEYS.lineage));
        const lookup = rosterLookup(slice);
        const onlyA = (id: string) => (id === 'm-cai' ? null : lookup(id));
        const vm = buildLineageTreePageViewModel(lineageTreeInputFromGeneral(
            { id: 'child-a', name: '趙小機', gender: 'male' },
            { kaimengRecord: slice.kaimeng['child-a'], lookupPerson: onlyA },
        ));
        assert.equals('m-zhang', vm.cells[1].id!);
        assert.equals(true, vm.cells[2].empty);
    });

    suite.test('GameSession 讀檔後保留 lineage 分區，再存檔不遺失 (PROG-2-11254)', async () => {
        const adapter = new MemoryStorageAdapter();
        const seed = new GameSession();
        seed.setRosterStore(new InMemoryRosterStore());
        await new PlayerSaveService(adapter).save({ ...seed.createSnapshot(), lineage: sliceWithPairing() });

        const restored = new GameSession();
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load());
        assert.equals('m-zhang', restored.lineage.kaimeng['child-a'].mentorAId);
        const rebuilt = restored.createSnapshot();
        assert.equals(JSON.stringify(normalizeLineageSlice(sliceWithPairing())), JSON.stringify(rebuilt.lineage));
        assert.equals(JSON.stringify(normalizeLineageSlice(undefined)), JSON.stringify(seed.createSnapshot().lineage), '沒開蒙過時 lineage 為空分區');
    });

    suite.test('名師稱號門檻（0／1／4／5／14／15）在往返後不變', () => {
        const counts = [0, 1, 4, 5, 14, 15];
        const expected = ['none', 'shifu', 'shifu', 'famous', 'famous', 'grandmaster'];
        const slice: LineageSaveSlice = { ...LINEAGE_SAVE_DEFAULT, teachLifetime: {} };
        counts.forEach((count, i) => { slice.teachLifetime[`m-${i}`] = count; });
        const restored = normalizeLineageSlice(roundTrip(slice));
        const titles = counts.map((_, i) => resolveTeacherTitle(restored.teachLifetime[`m-${i}`] ?? 0));
        assert.equals(expected.join(','), titles.join(','));
    });

    suite.test('生父母預設傳承不計入名師稱號（扣除豁免後計次）', () => {
        const records: LifetimeTeachRecord[] = [
            { mentorId: 'm-zhang', year: 201, isDefaultParentTeacher: true },
            { mentorId: 'm-zhang', year: 202, isDefaultParentTeacher: true },
            { mentorId: 'm-zhang', year: 203, isDefaultParentTeacher: false },
            { mentorId: 'm-zhang', year: 204, isDefaultParentTeacher: false },
            { mentorId: 'm-zhang', year: 205, isDefaultParentTeacher: false },
            { mentorId: 'm-cai', year: 206, isDefaultParentTeacher: false },
        ];
        const restored = roundTrip(records);
        // 三筆計次（shifu 門檻 1、famous 門檻 5）：不足 5，應為 shifu
        assert.equals('shifu', resolveLifetimeTeacherTitle('m-zhang', restored));
        assert.equals('shifu', resolveLifetimeTeacherTitle('m-cai', restored));
        assert.equals('none', resolveLifetimeTeacherTitle('m-nobody', restored));
    });

    suite.test('PlayerSaveService 傳承欄位 JSON 往返後讀回一致', () => {
        const queue: LineageMilestone[] = [
            { kind: 'grasp', generalId: 'child-a', season: 3 },
            { kind: 'coming-of-age', generalId: 'child-a', season: 7 },
        ];
        const base = createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date('2026-12-07T00:00:00Z'));
        const withLineage: PlayerSaveSnapshot = {
            ...base,
            lineageQueue: queue,
            pedigreeProbes: ['child-a|m-zhang'],
            hiddenLineageProbes: ['m-cai|p-1'],
            statProbes: ['m-zhang|str'],
            clanHall: '張氏堂',
        };
        const restored = validatePlayerSaveSnapshot(roundTrip(withLineage));
        assert.equals(JSON.stringify(queue), JSON.stringify(restored.lineageQueue));
        assert.equals('child-a|m-zhang', (restored.pedigreeProbes ?? []).join(','));
        assert.equals('m-cai|p-1', (restored.hiddenLineageProbes ?? []).join(','));
        assert.equals('m-zhang|str', (restored.statProbes ?? []).join(','));
        assert.equals('張氏堂', restored.clanHall ?? '');
    });

    suite.test('PlayerSaveService 存檔再讀檔（MemoryStorageAdapter）傳承欄位一致', async () => {
        const queue: LineageMilestone[] = [{ kind: 'grasp', generalId: 'child-a', season: 3 }];
        const base = createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date('2026-12-07T00:00:00Z'));
        const snapshot: PlayerSaveSnapshot = { ...base, lineageQueue: queue, pedigreeProbes: ['child-a|m-zhang'] };
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        await service.save(snapshot);
        const loaded = await service.load();
        assert.isTrue(loaded !== null);
        assert.equals(JSON.stringify(queue), JSON.stringify(loaded!.lineageQueue));
        assert.equals('child-a|m-zhang', (loaded!.pedigreeProbes ?? []).join(','));
    });

    suite.test('舊存檔缺傳承欄位：讀回預設（空隊列、空 probe），不報錯', () => {
        const legacy = roundTrip(createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(0))) as unknown as Record<string, unknown>;
        for (const key of ['lineageQueue', 'pedigreeProbes', 'hiddenLineageProbes', 'statProbes', 'clanHall', 'clanTradition', 'familySynergy', 'milestoneStage']) {
            delete legacy[key];
        }
        const restored = validatePlayerSaveSnapshot(legacy);
        assert.lengthEquals(0, restored.lineageQueue ?? []);
        assert.lengthEquals(0, restored.pedigreeProbes ?? []);
        assert.lengthEquals(0, restored.hiddenLineageProbes ?? []);
        assert.lengthEquals(0, restored.statProbes ?? []);
    });

    suite.test('傳承欄位型別錯誤：隊列丟棄不合法項目，probe 只留字串', () => {
        const raw = roundTrip(createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(0))) as unknown as Record<string, unknown>;
        raw.lineageQueue = [{ kind: 'bogus', generalId: 'x', season: 1 }, 'junk'];
        raw.pedigreeProbes = [1, 'ok'];
        const restored = validatePlayerSaveSnapshot(raw);
        assert.lengthEquals(0, restored.lineageQueue ?? []);
        assert.equals('ok', (restored.pedigreeProbes ?? []).join(','));
    });

    suite.test('lineage 分區經 PlayerSaveService 真實落地：存出→讀回欄位一致', async () => {
        const base = createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date('2026-12-07T00:00:00Z'));
        const original = sliceWithPairing();
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        await service.save({ ...base, lineage: original });
        const loaded = await service.load();
        assert.isTrue(loaded !== null);
        const restored = normalizeLineageSlice(loaded!.lineage);
        assert.equals(JSON.stringify(original.kaimeng), JSON.stringify(restored.kaimeng));
        assert.equals(JSON.stringify(original.kaimengByYear), JSON.stringify(restored.kaimengByYear));
        assert.equals(JSON.stringify(original.teachLifetime), JSON.stringify(restored.teachLifetime));
        assert.equals(JSON.stringify(original.teachByYear), JSON.stringify(restored.teachByYear));
    });

    suite.test('lineage 全空不寫入；舊檔缺 lineage 鍵讀回為 LINEAGE_SAVE_DEFAULT', () => {
        const base = createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(0));
        const emptyValidated = validatePlayerSaveSnapshot({ ...base, lineage: LINEAGE_SAVE_DEFAULT });
        assert.equals(undefined, emptyValidated.lineage);
        const legacy = roundTrip(base) as unknown as Record<string, unknown>;
        delete legacy.lineage;
        const restored = validatePlayerSaveSnapshot(legacy);
        assert.equals(JSON.stringify(LINEAGE_SAVE_DEFAULT), JSON.stringify(normalizeLineageSlice(restored.lineage)));
    });

    return suite;
}
