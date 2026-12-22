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
import { academyGradeOf, academyRatingScore, applyAcademyGraduation, midtermMissRatingDeduction, midtermPenaltyNoteOf } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { TRAINING_KINDS } from '../assets/scripts/core/systems/NurtureSystem';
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

    suite.test('結業成長值：詳情讀的 dualLayerStats 實力欄與名冊平面欄位同一份，資質不動', () => {
        const zhao = {
            ...CHILD, id: 'child-a', str: 72, lea: 62, int: 70, pol: 56, cha: 71, luk: 80,
            stats: { str: 72, lea: 62, int: 70, pol: 56, cha: 71, luk: 80 },
            dualLayerStats: { str: { base: 72, current: 72, prowess: 100 }, luk: { base: 80, current: 80 } },
        } as unknown as GeneralConfig;
        const g = applyAcademyGraduation(zhao, snapshot()).general as unknown as Record<string, any>;
        for (const key of ACADEMY_STAT_KEYS) {
            assert.equals(g[key], g.dualLayerStats[key].prowess);
            assert.equals(g[key], g.stats[key]);
        }
        assert.equals(210, g.dualLayerStats.str.prowess);
        assert.equals(72, g.dualLayerStats.str.current);
        assert.equals(80, g.stats.luk);
        assert.equals(100, (zhao as any).dualLayerStats.str.prowess);
    });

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

    suite.test('結業後買戰法剩下的學識點寫進名冊並存檔，讀檔還在（PROG-2-11575）', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        await first.graduateFromAcademy('child-a', snapshot());
        const ledger = { balance: 37, earned: 80, spent: 43, entries: [] };
        assert.isTrue(await first.saveGraduateKnowledgeLedger('child-a', ledger));
        assert.isFalse(await first.saveGraduateKnowledgeLedger('nobody', ledger));
        const second = makeSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        assert.equals(37, second.roster.find((x) => x.id === 'child-a')!.academyKnowledgeLedger?.balance);
    });

    suite.test('期末加點寫回：加點照傳入值，技能欄位保留名冊現值（舊副本不洗掉剛升的技能）', async () => {
        const session = makeSession(new MemoryStorageAdapter());
        await session.graduateFromAcademy('child-a', snapshot());
        const live = JSON.parse(JSON.stringify(session.roster.find((x) => x.id === 'child-a'))) as GeneralConfig;
        assert.isTrue(live.skillMeta !== undefined);
        const stale = { ...live, str: 999, learnedTactics: [], skillMeta: undefined } as unknown as GeneralConfig;
        assert.isTrue(await session.saveAcademyFinalAllocGeneral(stale));
        const g = session.roster.find((x) => x.id === 'child-a')!;
        assert.equals(999, g.str);
        assert.isTrue((g.learnedTactics ?? []).indexOf('TAC_LIAODI_JIXIAN') >= 0);
        assert.equals(JSON.stringify(live.skillMeta), JSON.stringify(g.skillMeta));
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

    suite.test('結業評級邊界（academyRatingScore：200 內每 2 點 1 分、200 以上每 4 點 1 分；門檻 S≥641、A≥609、B≥574（12/12 使用者本人確認，依 sim 一般玩家校準），兩學年 12/11 sim4 夏訓／學堂／傳承爆發接引擎後重校（建議值待 PM 校準））', () => {
        // 前四維固定 200（各 100 分），第五維 >200 時 100 + floor((stat-200)/4)
        assert.equals('S', academyGradeOf(statsOf(400, 400, 400, 400, 400)));   // 750
        assert.equals('S', academyGradeOf(statsOf(200, 200, 200, 200, 764)));   // 641
        assert.equals('A', academyGradeOf(statsOf(200, 200, 200, 200, 763)));   // 640
        assert.equals('A', academyGradeOf(statsOf(200, 200, 200, 200, 636)));   // 609
        assert.equals('B', academyGradeOf(statsOf(200, 200, 200, 200, 635)));   // 608
        assert.equals('B', academyGradeOf(statsOf(200, 200, 200, 200, 496)));   // 574
        assert.equals('C', academyGradeOf(statsOf(200, 200, 200, 200, 495)));   // 573
    });

    suite.test('200 以上每 4 點算 1 分：單項 500 算 175，三維堆滿即達 S，不再被硬封頂', () => {
        assert.equals(175, academyRatingScore(statsOf(500, 0, 0, 0, 0)));
        assert.equals(100, academyRatingScore(statsOf(200, 0, 0, 0, 0)));
        assert.equals(100, academyRatingScore(statsOf(203, 0, 0, 0, 0)), '203 還不到下一分');
        assert.equals(101, academyRatingScore(statsOf(204, 0, 0, 0, 0)));
        assert.equals(875, academyRatingScore(statsOf(500, 500, 500, 500, 500)), '滿分 875');
        assert.equals('C', academyGradeOf(statsOf(500, 0, 0, 0, 0)));           // 175
        assert.equals('S', academyGradeOf(statsOf(500, 500, 500, 500, 0)));     // 700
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
            const score = academyRatingScore(stats);
            const expected = score >= ACADEMY_GRADE_SCORE_MIN.S ? 'S' : score >= ACADEMY_GRADE_SCORE_MIN.A ? 'A' : score >= ACADEMY_GRADE_SCORE_MIN.B ? 'B' : 'C';
            assert.equals(expected, academyGradeOf(stats));
        }
    });

    suite.test('結業寫回的評級走新公式（applyAcademyGraduation.grade 與 academyGradeOf 一致）', () => {
        const stats = statsOf(200, 200, 200, 200, 636);           // 609 → A
        const result = applyAcademyGraduation(CHILD, snapshot({ stats }));
        assert.equals('A', result.grade);
        assert.equals(academyGradeOf(stats), result.grade);
        assert.equals(1436, result.statTotal);
    });

    suite.test('期中未達標：結業評級分固定扣 midtermMissDeduction（12/09 裁定，不補考），扣完不低於 0', () => {
        const deduction = ACADEMY_GROWTH_RULES.rating.midtermMissDeduction;
        const stats = statsOf(200, 200, 200, 200, 636);           // 原始 609 → A
        assert.equals(0, midtermMissRatingDeduction(false));
        assert.equals(0, midtermMissRatingDeduction(undefined));
        assert.equals(deduction, midtermMissRatingDeduction(true));
        assert.equals(609, academyRatingScore(stats));
        assert.equals(609 - deduction, academyRatingScore(stats, deduction));
        assert.equals('A', academyGradeOf(stats));
        assert.equals('B', academyGradeOf(stats, deduction));     // 609 - 30 = 579 → B
        assert.equals(0, academyRatingScore(statsOf(0, 0, 0, 0, 0), deduction), '扣完不低於 0');
    });

    suite.test('期中未達標快照結業寫回：評級與 academyGradeOf(stats, 扣分) 一致；未達標旗標缺值不扣', () => {
        const stats = statsOf(200, 200, 200, 200, 636);
        const plain =applyAcademyGraduation(CHILD, snapshot({ stats }));
        const missed = applyAcademyGraduation(CHILD, snapshot({ stats, midtermMissed: true }));
        const notMissed = applyAcademyGraduation(CHILD, snapshot({ stats, midtermMissed: false }));
        assert.equals('A', plain.grade);
        assert.equals('B', missed.grade);
        assert.equals('A', notMissed.grade);
        assert.equals(academyGradeOf(stats, ACADEMY_GROWTH_RULES.rating.midtermMissDeduction), missed.grade);
    });

    suite.test('期中未達標說明資料：扣分為 0 回 null，有扣分回 ui.academy.rating.midterm_penalty 與扣分值', () => {
        assert.equals(null, midtermPenaltyNoteOf(0));
        const note = midtermPenaltyNoteOf(20);
        assert.equals('ui.academy.rating.midterm_penalty', note!.key);
        assert.equals('20', note!.args[0]);
    });

    return suite;
}
