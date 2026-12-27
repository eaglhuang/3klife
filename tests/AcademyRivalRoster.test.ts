/**
 * AcademyRivalRoster 單元測試：同代宿敵（每屆 3 位、±2 歲、usedRivalIds 永久不重出）與學府存檔 schema v1→v2 轉換。
 * 轉換只動 schemaVersion、usedRivalIds、rivalRoster；進行中舊檔保留原本那位勁敵與 rivalWinTurns，不重抽。
 */
import { assert, TestSuite } from './TestRunner';
import { getAcademyRival, pickRivalRoster, type AcademyRivalCandidate } from '../assets/scripts/core/systems/nurture/AcademyRival';
import {
    ACADEMY_SNAPSHOT_SCHEMA_VERSION,
    migrateAcademySnapshotToV2,
    normalizeAcademyRecord,
    isValidAcademySnapshot,
} from '../assets/scripts/core/services/GameAcademySaveStore';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

const FIXED_RNG = (): number => 0.5;
const FALLBACK_TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'normal' } as unknown as GameTimeState;

/** 舊版（schema v1）進行中快照：只有 v1 時期就有的欄位。 */
function legacyV1(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        schemaVersion: 1,
        clanUuid: 'clan-1',
        childId: 'child-1',
        academyId: 'ACAD_YINGCHUAN',
        currentTurn: 5,
        energy: 80,
        controlMode: 'AUTO',
        prngSeedHex: 'ab12',
        stepIndex: 0,
        sessionCrashCounter: 0,
        stats: { str: 10, lea: 11, int: 12, pol: 13, cha: 14 },
        learnedTactics: [],
        learnedTraits: [],
        gimmickStatePayload: {},
        chronicles: [{ turn: 1, title: '入學', description: '入學' }],
        pendingInterrupt: null,
        interruptOptions: [],
        midtermPolicy: null,
        resonanceLockTurns: 0,
        graduated: false,
        rivalWinTurns: [3],
        childAge: 16,
        ...overrides,
    };
}

function asSnapshot(raw: Record<string, unknown>): AcademyStateSnapshot {
    return raw as unknown as AcademyStateSnapshot;
}

function record(committed: Record<string, unknown>, before: Record<string, unknown> | null = null): unknown {
    return { committed, before, action: null, acknowledged: true, frozenGameTime: FALLBACK_TIME };
}

const POOL: AcademyRivalCandidate[] = [
    { id: 'gen-a', age: 14 },
    { id: 'gen-b', age: 15 },
    { id: 'gen-c', age: 16 },
    { id: 'gen-d', age: 17 },
    { id: 'gen-e', age: 18 },
    { id: 'gen-f', age: 19 },
    { id: 'gen-g', age: 12 },
];

export function createAcademyRivalRosterSuite(): TestSuite {
    const suite = new TestSuite('AcademyRivalRoster');

    suite.test('同代篩選：只取年紀差 ±2 內的人選，範圍外不入選', () => {
        const ids = pickRivalRoster(POOL, 16, [], FIXED_RNG);
        for (const id of ids) {
            const c = POOL.find((p) => p.id === id)!;
            assert.isTrue(Math.abs(c.age - 16) <= 2, `${id} 年紀差 ≤ 2`);
        }
        assert.isTrue(!ids.includes('gen-f'), '19 歲（差 3）不入選');
        assert.isTrue(!ids.includes('gen-g'), '12 歲（差 4）不入選');
    });

    suite.test('每屆最多 3 位，不重複', () => {
        const ids = pickRivalRoster(POOL, 16, [], FIXED_RNG);
        assert.equals(3, ids.length, '滿 3 位');
        assert.equals(3, new Set(ids).size, '無重複');
    });

    suite.test('遇過的宿敵永久不再出現（usedRivalIds 排除）', () => {
        const ids = pickRivalRoster(POOL, 16, ['gen-b', 'gen-c', 'gen-d'], FIXED_RNG);
        assert.isTrue(!ids.includes('gen-b') && !ids.includes('gen-c') && !ids.includes('gen-d'), '已遇過者不出現');
    });

    suite.test('兩屆之間：上一屆 3 位記入 usedRivalIds 後，下一屆不重出', () => {
        const first = pickRivalRoster(POOL, 16, [], FIXED_RNG);
        const second = pickRivalRoster(POOL, 16, first, FIXED_RNG);
        for (const id of second) assert.isTrue(!first.includes(id), `${id} 不與上屆重複`);
    });

    suite.test('可選對手不足 3 位：有幾位用幾位、不重複、不崩潰', () => {
        const ids = pickRivalRoster(POOL, 16, ['gen-a', 'gen-b', 'gen-d', 'gen-e'], FIXED_RNG);
        assert.equals(1, ids.length, '只剩 gen-c 一位');
        assert.equals('gen-c', ids[0], '剩下的那位');
    });

    suite.test('0 位時回空陣列（畫面不顯示）；缺 childAge 也回空陣列', () => {
        assert.equals(0, pickRivalRoster(POOL, 16, POOL.map((p) => p.id), FIXED_RNG).length, '全部已遇過 → 0 位');
        assert.equals(0, pickRivalRoster([], 16, [], FIXED_RNG).length, '無候選 → 0 位');
        assert.equals(0, pickRivalRoster(POOL, undefined, [], FIXED_RNG).length, '缺 childAge → 0 位');
    });

    suite.test('候選重複 id 與壞資料略過，不會重複入選', () => {
        const dirty: AcademyRivalCandidate[] = [{ id: 'x', age: 16 }, { id: 'x', age: 16 }, { id: '', age: 16 }, { id: 'y', age: Number.NaN }];
        assert.equals(1, pickRivalRoster(dirty, 16, [], FIXED_RNG).length, '只剩一位 x');
    });

    suite.test('舊檔 v1 進行中轉 v2：名冊＝原本那位學府勁敵，不重抽、rivalWinTurns 保留', () => {
        const rival = getAcademyRival('ACAD_YINGCHUAN')!;
        const snap = migrateAcademySnapshotToV2(asSnapshot(legacyV1()));
        assert.equals(ACADEMY_SNAPSHOT_SCHEMA_VERSION, snap.schemaVersion, '版號 2');
        assert.equals(1, (snap.rivalRoster ?? []).length, '名冊 1 位（原本那位）');
        assert.equals(rival.id, snap.rivalRoster![0], '名冊是原本那位勁敵');
        assert.isTrue((snap.usedRivalIds ?? []).includes(rival.id), '原勁敵記入 usedRivalIds');
        assert.equals(3, snap.rivalWinTurns![0], 'rivalWinTurns 保留');
    });

    suite.test('舊檔 v1 已結業：名冊與 usedRivalIds 為空', () => {
        const snap = migrateAcademySnapshotToV2(asSnapshot(legacyV1({ graduated: true, currentTurn: 40 })));
        assert.equals(2, snap.schemaVersion, '版號 2');
        assert.equals(0, (snap.rivalRoster ?? []).length, '名冊空');
        assert.equals(0, (snap.usedRivalIds ?? []).length, '已遇過空');
    });

    suite.test('轉換不改寫玩家其他資料（能力、編年、回合、勝場、種子）', () => {
        const before = legacyV1();
        const after = migrateAcademySnapshotToV2(asSnapshot(JSON.parse(JSON.stringify(before)))) as unknown as Record<string, unknown>;
        for (const key of Object.keys(before)) {
            if (key === 'schemaVersion') continue;
            assert.equals(JSON.stringify(before[key]), JSON.stringify(after[key]), `${key} 原樣`);
        }
    });

    suite.test('轉換冪等：轉兩次結果與轉一次相同，不重複記入 usedRivalIds', () => {
        const once = migrateAcademySnapshotToV2(asSnapshot(legacyV1()));
        const twice = migrateAcademySnapshotToV2(JSON.parse(JSON.stringify(once)) as AcademyStateSnapshot);
        assert.equals(JSON.stringify(once), JSON.stringify(twice), '兩次結果相同');
    });

    suite.test('轉換寫到一半中斷（committed 已轉、before 仍 v1）：重讀不壞、不重複', () => {
        const committedHalf = migrateAcademySnapshotToV2(asSnapshot(legacyV1())) as unknown as Record<string, unknown>;
        const raw = record(committedHalf, legacyV1({ currentTurn: 4 }));
        const first = normalizeAcademyRecord(raw, FALLBACK_TIME)!;
        const second = normalizeAcademyRecord(JSON.parse(JSON.stringify(first)), FALLBACK_TIME)!;
        assert.equals(2, first.committed.schemaVersion, 'committed 版號 2');
        assert.equals(2, first.before!.schemaVersion, 'before 補轉為 2');
        assert.equals(1, first.committed.usedRivalIds!.length, '原勁敵只記一次');
        assert.equals(JSON.stringify(first), JSON.stringify(second), '重讀結果一致');
    });

    suite.test('培育進行中舊檔經 normalizeAcademyRecord：名冊與 rivalWinTurns 不被換掉', () => {
        const rec = normalizeAcademyRecord(record(legacyV1()), FALLBACK_TIME)!;
        assert.isTrue(isValidAcademySnapshot(rec.committed), '合格快照');
        assert.equals(getAcademyRival('ACAD_YINGCHUAN')!.id, rec.committed.rivalRoster![0], '名冊不換人');
        assert.equals(3, rec.committed.rivalWinTurns![0], '勝場保留');
    });

    suite.test('存檔版號：1、2 合格，其他版號不合格', () => {
        assert.isTrue(isValidAcademySnapshot(asSnapshot(legacyV1())), 'v1 合格（讀時轉換）');
        assert.isTrue(isValidAcademySnapshot(asSnapshot(legacyV1({ schemaVersion: 2 }))), 'v2 合格');
        assert.isTrue(!isValidAcademySnapshot(asSnapshot(legacyV1({ schemaVersion: 3 }))), 'v3 不合格');
    });

    suite.test('v2 名冊讀入時去重、截到 3 位，壞值丟掉', () => {
        const snap = migrateAcademySnapshotToV2(asSnapshot(legacyV1({
            schemaVersion: 2,
            rivalRoster: ['a', 'a', 'b', 'c', 'd', 42],
            usedRivalIds: ['a', '', 'a'],
        })));
        assert.equals('a,b,c', (snap.rivalRoster ?? []).join(','), '名冊去重截 3');
        assert.equals('a', (snap.usedRivalIds ?? []).join(','), '已遇過去重');
    });

    return suite;
}
