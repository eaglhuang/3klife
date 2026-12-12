/**
 * 學府成就結業判定（PROG-2-11817）：累計存在收藏框架，結業時判定並回傳新解鎖
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_ACHIEVEMENT_COLLECTION_ID, ACADEMY_PROGRESS_COLLECTION_ID, academyAchievementFacts, academyAchievementName, academyRunCountersOf, buildAcademyAchievementCollectionDefs, settleAcademyAchievements, type AcademyAchievementStorePort } from '../assets/scripts/core/systems/nurture/AcademyAchievementSettle';
import { ACADEMY_ACHIEVEMENT_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyAchievements';
import { getAcademyEventChains } from '../assets/scripts/core/systems/nurture/AcademyEventChain';
import { withRivalWinRecorded } from '../assets/scripts/core/systems/nurture/AcademyRival';
import { eatCanteenDish } from '../assets/scripts/core/systems/nurture/AcademyCanteenWire';
import { withAffixesSeen, type AffixResolution } from '../assets/scripts/core/systems/nurture/AcademyAffix';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function memoryPort(): AcademyAchievementStorePort & { data: Record<string, string[]> } {
    const data: Record<string, string[]> = {};
    return {
        data,
        unlocked: async (c) => data[c] ?? [],
        unlock: async (c, e) => { data[c] = [...(data[c] ?? []).filter((x) => x !== e), e]; },
    };
}

function snap(over: Record<string, unknown> = {}): Readonly<AcademyStateSnapshot> {
    return { academyId: 'ACAD_YINGCHUAN', chronicles: [], midtermMissed: false, rainbowTotalCount: 0, courseResidentBonds: {}, ...over } as unknown as AcademyStateSnapshot;
}

export function createAcademyAchievementSettleSuite(): TestSuite {
    const suite = new TestSuite('AcademyAchievementSettle (學府成就結業判定 PROG-2-11817)');

    suite.test('收藏分類定義：成就分類含全部成就 id，累計分類含各學府與次數條目', () => {
        const defs = buildAcademyAchievementCollectionDefs();
        const ach = defs.find((d) => d.collectionId === ACADEMY_ACHIEVEMENT_COLLECTION_ID)!;
        assert.equals(ACADEMY_ACHIEVEMENT_CONFIG.achievements.length, ach.entries.length);
        const prog = defs.find((d) => d.collectionId === ACADEMY_PROGRESS_COLLECTION_ID)!;
        assert.isTrue(prog.entries.some((e) => e.entryId === 'grad.ACAD_YINGCHUAN') && prog.entries.some((e) => e.entryId === 's.ACAD_LUOYANG') && prog.entries.some((e) => e.entryId === 'count.1'));
    });

    suite.test('第一次結業：解鎖「初出茅廬」；累計記下學府與第 1 次；再結業不重複解鎖', async () => {
        const port = memoryPort();
        const first = await settleAcademyAchievements(snap(), 'B', port);
        assert.isTrue(first.indexOf('ach.academy.first_graduation') >= 0, first.join(','));
        assert.isTrue(port.data[ACADEMY_PROGRESS_COLLECTION_ID].indexOf('grad.ACAD_YINGCHUAN') >= 0);
        assert.isTrue(port.data[ACADEMY_PROGRESS_COLLECTION_ID].indexOf('count.1') >= 0);
        const second = await settleAcademyAchievements(snap(), 'B', port);
        assert.isTrue(second.indexOf('ach.academy.first_graduation') < 0, '已解鎖不再回傳');
        assert.isTrue(port.data[ACADEMY_PROGRESS_COLLECTION_ID].indexOf('count.2') >= 0, '次數累計到 2');
    });

    suite.test('本局計數（runCounters）傳進來會參與判定：一局內贏兩次勁敵即解鎖宿敵難纏', async () => {
        const without = await settleAcademyAchievements(snap(), 'B', memoryPort());
        assert.isTrue(without.indexOf('ach.academy.rival_nemesis') < 0, '沒傳計數不該解鎖');
        const port = memoryPort();
        const got = await settleAcademyAchievements(snap(), 'B', port, { rivalWinCount: 2 });
        assert.isTrue(got.indexOf('ach.academy.rival_first_win') >= 0, got.join(','));
        assert.isTrue(got.indexOf('ach.academy.rival_nemesis') >= 0, got.join(','));
        assert.isTrue(port.data[ACADEMY_ACHIEVEMENT_COLLECTION_ID].indexOf('ach.academy.rival_nemesis') >= 0, '寫進收藏');
    });

    suite.test('academyRunCountersOf：整條連鎖鏈段全數觸發才算完成一條，半條不算；舊檔缺欄位為 0', async () => {
        assert.equals(0, academyRunCountersOf(snap()).chainCompletedCount);
        const chain = getAcademyEventChains()[0];
        const all = chain.segments.map((seg, i) => ({ segmentId: seg.id, seasonIndex: i }));
        assert.equals(1, academyRunCountersOf(snap({ eventChainTriggered: all })).chainCompletedCount);
        if (all.length > 1) assert.equals(0, academyRunCountersOf(snap({ eventChainTriggered: all.slice(0, -1) })).chainCompletedCount);
        const got = await settleAcademyAchievements(snap({ eventChainTriggered: all }), 'B', memoryPort(), academyRunCountersOf(snap({ eventChainTriggered: all })));
        assert.isTrue(got.indexOf('ach.academy.chain_first') >= 0, got.join(','));
    });

    suite.test('連鎖成就區隔：單條連鎖結業只解鎖連環有續，不會同時解鎖雙線連載；兩條以上才解鎖雙線連載', async () => {
        const chains = getAcademyEventChains();
        assert.isTrue(chains.length >= 2, '至少要兩條連鎖才能測區隔');
        const seasonal = (chain: ReturnType<typeof getAcademyEventChains>[number], base: number) =>
            chain.segments.map((seg, i) => ({ segmentId: seg.id, seasonIndex: base + i }));
        const one = seasonal(chains[0], 0);
        const oneGot = await settleAcademyAchievements(snap({ eventChainTriggered: one }), 'B', memoryPort(), academyRunCountersOf(snap({ eventChainTriggered: one })));
        assert.isTrue(oneGot.indexOf('ach.academy.chain_first') >= 0, oneGot.join(','));
        assert.isTrue(oneGot.indexOf('ach.academy.chain_double') < 0, '單條不該解鎖雙線連載：' + oneGot.join(','));
        const two = [...one, ...seasonal(chains[1], 100)];
        const twoCounters = academyRunCountersOf(snap({ eventChainTriggered: two }));
        assert.equals(2, twoCounters.chainCompletedCount);
        const twoGot = await settleAcademyAchievements(snap({ eventChainTriggered: two }), 'B', memoryPort(), twoCounters);
        assert.isTrue(twoGot.indexOf('ach.academy.chain_double') >= 0, twoGot.join(','));
    });

    suite.test('S 評級：解鎖榜首之光並記下 s.<學府>；非 S 不記', async () => {
        const port = memoryPort();
        const fresh = await settleAcademyAchievements(snap(), 'S', port);
        assert.isTrue(fresh.indexOf('ach.academy.first_s_grade') >= 0);
        assert.isTrue(port.data[ACADEMY_PROGRESS_COLLECTION_ID].indexOf('s.ACAD_YINGCHUAN') >= 0);
        const b = memoryPort();
        await settleAcademyAchievements(snap(), 'A', b);
        assert.isTrue(b.data[ACADEMY_PROGRESS_COLLECTION_ID].indexOf('s.ACAD_YINGCHUAN') < 0);
    });

    suite.test('單次欄位：期中失分、訓練失敗、彩圈、羈絆最大值都從快照算出', () => {
        const clean = academyAchievementFacts(snap({ rainbowTotalCount: 3, courseResidentBonds: { a: 20, b: 85 } }));
        assert.isTrue(clean.midtermPerfect && clean.flawlessYear);
        assert.equals(3, clean.colorCircleLinks);
        assert.equals(85, clean.mentorBondMax);
        const dirty = academyAchievementFacts(snap({ midtermMissed: true, chronicles: [{ kind: 'TRAIN_FAILED', title: 'x', turn: 3 }] }));
        assert.isFalse(dirty.midtermPerfect);
        assert.isFalse(dirty.flawlessYear);
    });

    suite.test('寫入失敗會丟錯由呼叫端接住；成就名稱依語系取字，未知語系退回繁中，未知 id 回 id', async () => {
        const bad: AcademyAchievementStorePort = { unlocked: async () => [], unlock: async () => { throw new Error('boom'); } };
        let threw = false;
        try { await settleAcademyAchievements(snap(), 'B', bad); } catch { threw = true; }
        assert.isTrue(threw);
        assert.equals('初出茅廬', academyAchievementName('ach.academy.first_graduation', 'en'));
        assert.equals('初出茅庐', academyAchievementName('ach.academy.first_graduation', 'zh-CN'));
        assert.equals('nope', academyAchievementName('nope', 'zh-TW'));
    });


    suite.test('真實流程資料：勁敵勝場與食堂季數寫進快照，結業才解得到宿敵與四季成就；舊存檔全 0', async () => {
        const base = snap({ currentTurn: 5, energy: 10, energyMax: 100, mood: 50, childId: 'kid1', graduated: false });
        // 勁敵：期中、期末各贏一場（同回合重複記不加）
        const win = (round: number) => ({ schoolId: 'ACAD_YINGCHUAN', exam: 'midterm', round, rivalScore: 1, playerScore: 99, outcome: 'win', lineKey: '', rivalNameKey: '' } as unknown as Parameters<typeof withRivalWinRecorded>[1]);
        let s1 = withRivalWinRecorded(base, win(18));
        s1 = withRivalWinRecorded(s1, win(18));
        s1 = withRivalWinRecorded(s1, win(36));
        assert.equals(2, academyRunCountersOf(s1).rivalWinCount);
        const lose = { ...win(10), outcome: 'lose' } as unknown as Parameters<typeof withRivalWinRecorded>[1];
        assert.equals(2, academyRunCountersOf(withRivalWinRecorded(s1, lose)).rivalWinCount);
        // 食堂：四個季節各吃一次
        let s2: AcademyStateSnapshot = s1;
        for (const turn of [1, 10, 19, 28]) {
            const eaten = eatCanteenDish({ ...s2, currentTurn: turn, canteenEatenTurn: undefined });
            assert.isTrue(eaten !== null);
            s2 = eaten!.snapshot;
        }
        assert.equals(4, academyRunCountersOf(s2).canteenSeasonCount);
        const port = memoryPort();
        const got = await settleAcademyAchievements(s2, 'B', port, academyRunCountersOf(s2));
        assert.isTrue(got.indexOf('ach.academy.rival_nemesis') >= 0 && got.indexOf('ach.academy.rival_first_win') >= 0, got.join(','));
        const old = academyRunCountersOf(snap());
        assert.equals(0, old.rivalWinCount);
        assert.equals(0, old.canteenSeasonCount);
        assert.equals(0, old.breakthroughCount);
    });

    suite.test('家學層級與詞條數：houseLevel 參數與 affixIdsSeen 進 runCounters，缺值為 0', () => {
        const snap = { affixIdsSeen: ['a', 'b', 'a'] } as unknown as AcademyStateSnapshot;
        const c = academyRunCountersOf(snap, 3);
        assert.equals(3, c.houseLearningLevel);
        assert.equals(2, c.affixCollectCount);
        const d = academyRunCountersOf({} as unknown as AcademyStateSnapshot);
        assert.equals(0, d.houseLearningLevel);
        assert.equals(0, d.affixCollectCount);
    });

    suite.test('withAffixesSeen：旗標關閉不動；開啟時輪替與挑戰詞綴去重寫入', () => {
        const base = { affixIdsSeen: ['a'] };
        const off = { enabled: false, rotationId: null, challengeIds: [] } as unknown as AffixResolution;
        assert.equals(base, withAffixesSeen(base, off));
        const on = { enabled: true, rotationId: 'r', challengeIds: ['a', 'c'] } as unknown as AffixResolution;
        assert.equals('a,r,c', (withAffixesSeen(base, on).affixIdsSeen ?? []).join(','));
    });

    return suite;
}
