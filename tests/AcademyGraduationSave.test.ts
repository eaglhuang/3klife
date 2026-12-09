/**
 * AcademyGraduationSave — 學府結業寫回名冊並存檔（PROG-2-1909）
 *
 * Unity 對照：EditMode Test 驗證存檔往返。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { academyGradeOf, applyAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { computeRatingScore, TRAINING_KINDS } from '../assets/scripts/core/systems/NurtureSystem';
import { ACADEMY_GRADE_SCORE_MIN } from '../assets/scripts/core/systems/nurture/AcademyGraduation';

/** 五維實力（學府 stats，0～500）→ 評級；用來對照 doc_spec_1150 的邊界 */
function statsOf(str: number, lea: number, int: number, pol: number, cha: number): Record<AcademyStatKey, number> {
    return { str, lea, int, pol, cha };
}

const CHILD = { id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: ['TRT_OLD'] } as unknown as GeneralConfig;

function snapshot(overrides: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    return {
        graduated: true, childId: 'child-a',
        stats: { str: 210, lea: 180, int: 150, pol: 120, cha: 140 },
        learnedTactics: ['TAC_LIAODI_JIXIAN'], learnedTraits: ['TRT_GANGYI_GUOGAN', 'TRT_OLD', 'TRT_GANGYI_GUOGAN'],
        ...overrides,
    } as unknown as AcademyStateSnapshot;
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setRandomSource(() => 0.4);
    return session;
}

export function createAcademyGraduationSaveSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationSave (結業特質落存檔 PROG-2-1909)');

    suite.test('結業特質寫進 learnedTraits，重複與既有的不再加', () => {
        const result = applyAcademyGraduation(CHILD, snapshot());
        assert.equals('TRT_GANGYI_GUOGAN', result.traits.join(','));
        assert.equals('TRT_OLD,TRT_GANGYI_GUOGAN', result.general.learnedTraits!.join(','));
        assert.equals('TRT_OLD', CHILD.learnedTraits!.join(','));
    });

    suite.test('GameSession 結業後自動存檔，讀檔仍保有五維、戰法、特質', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        const result = await first.graduateFromAcademy('child-a', snapshot());
        assert.isTrue(result !== null);
        const second = makeSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        const g = second.roster.find((x) => x.id === 'child-a')!;
        assert.equals(210, g.str);
        assert.isTrue((g.learnedTactics ?? []).indexOf('TAC_LIAODI_JIXIAN') >= 0);
        assert.equals('TRT_OLD,TRT_GANGYI_GUOGAN', (g.learnedTraits ?? []).join(','));
    });

    suite.test('查無武將回傳 null；未結業拋錯且名冊不變', async () => {
        const session = makeSession(new MemoryStorageAdapter());
        assert.equals(null, await session.graduateFromAcademy('nobody', snapshot()));
        let threw = false;
        try { await session.graduateFromAcademy('child-a', snapshot({ graduated: false })); } catch { threw = true; }
        assert.isTrue(threw);
        assert.equals(30, session.roster.find((x) => x.id === 'child-a')!.str);
    });

    suite.test('學府 stats 鍵與培育 TrainingKind 同一組五鍵（順序不同無妨），可直接套用 RatingScore 公式', () => {
        assert.equals([...TRAINING_KINDS].sort().join(','), [...ACADEMY_STAT_KEYS].sort().join(','));
    });

    suite.test('結業評級邊界（學府 RatingScore，門檻 ACADEMY_GRADE_SCORE_MIN S≥430、A≥400、B≥250）', () => {
        assert.equals('S', academyGradeOf(statsOf(200, 200, 200, 200, 200)));   // 500
        assert.equals('S', academyGradeOf(statsOf(200, 200, 200, 200, 60)));    // 430
        assert.equals('A', academyGradeOf(statsOf(200, 200, 200, 200, 58)));    // 429
        assert.equals('A', academyGradeOf(statsOf(200, 200, 200, 200, 0)));     // 400
        assert.equals('B', academyGradeOf(statsOf(200, 200, 200, 198, 0)));     // 399
        assert.equals('B', academyGradeOf(statsOf(200, 200, 100, 0, 0)));       // 250
        assert.equals('C', academyGradeOf(statsOf(200, 200, 99, 0, 0)));        // 249
    });

    suite.test('單項上限 100：某項 500 只計 100 分，不會靠一科撐成 S', () => {
        assert.equals(100, computeRatingScore(statsOf(500, 0, 0, 0, 0)));
        assert.equals('C', academyGradeOf(statsOf(500, 0, 0, 0, 0)));
    });

    suite.test('學府評級＝RatingScore 分數套用學府門檻（ACADEMY_GRADE_SCORE_MIN），不沿用培育門檻', () => {
        const samples = [
            statsOf(210, 180, 150, 120, 140),
            statsOf(500, 500, 500, 500, 500),
            statsOf(0, 0, 0, 0, 0),
            statsOf(200, 200, 200, 200, 98),
            statsOf(137, 260, 44, 401, 90),
        ];
        for (const stats of samples) {
            const score = computeRatingScore(stats);
            const expected = score >= ACADEMY_GRADE_SCORE_MIN.S ? 'S' : score >= ACADEMY_GRADE_SCORE_MIN.A ? 'A' : score >= ACADEMY_GRADE_SCORE_MIN.B ? 'B' : 'C';
            assert.equals(expected, academyGradeOf(stats));
        }
    });

    suite.test('結業寫回的評級走新公式（applyAcademyGraduation.grade 與 academyGradeOf 一致）', () => {
        const stats = statsOf(200, 200, 200, 200, 30);
        const result = applyAcademyGraduation(CHILD, snapshot({ stats }));
        assert.equals('A', result.grade);
        assert.equals(academyGradeOf(stats), result.grade);
        assert.equals(830, result.statTotal);
    });

    return suite;
}
