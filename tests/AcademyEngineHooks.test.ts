/**
 * AcademyEngineHooks — 學府引擎掛接整合測試（PROG-2-11471）：
 * 受傷（扭傷擲骰、回合推進、保健室痊癒）、夏訓（回合記錄、收益倍率）、外出相遇（抽取、好感寫入快照）。
 * 所有掛接都靠選填欄位啟用；欄位缺值的舊快照行為必須與掛接前完全一致。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_OUTING_ENCOUNTER_RULES } from '../assets/scripts/core/systems/nurture/AcademyOutingEncounter';
import { ACADEMY_INJURY_RULES, createInjury } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import {
    applySummerCampGain,
    startSummerCamp,
    summerCampRules,
} from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import {
    createAcademySnapshot,
    previewAcademyTrain,
    recordAcademyOutingBond,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import burstConfigRaw from '../assets/resources/data/lineage-burst-config.json';
import { failRateReductionOf } from '../assets/scripts/core/systems/nurture/AcademyFacilityBonus';
import { settleYearEndPrayer } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import { academyGradeOf, midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_STAT_KEYS, ACADEMY_YEAR_TURNS, AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { onNewMoodRules, pinLegacyMood } from './AcademyLegacyMoodRules';

function makeSnapshot(childId: string, extra: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: 'world-hooks',
        clanUuid: 'clan-hooks',
        childId,
        academyId: AcademyId.YINGCHUAN,
        admissionTurn: 48,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
    const { injury: _i, yearTrainByStat: _t, yearRingByStat: _r, ...legacy } = base;
    return { ...legacy, ...extra } as AcademyStateSnapshot;
}

const TRAIN_STR = { actionType: 'TRAIN' as const, targetStat: 'str' as const };

/** 找一個第一次訓練就扭傷的快照（確定性種子逐一試，找不到就丟錯） */
function findSprainedChild(): { before: AcademyStateSnapshot; after: AcademyStateSnapshot } {
    for (let i = 0; i < 600; i++) {
        const before = makeSnapshot(`sprain-${i}`, { injury: createInjury() });
        const after = resolveAcademyAction(before, TRAIN_STR);
        if (after.injury && after.injury.kind === 'sprain') return { before, after };
    }
    throw new Error('600 個種子都沒有扭傷，檢查 rollTrainSprain');
}

/** 找一個第一次外出就遇到相遇的快照 */
function findEncounterChild(extra: Partial<AcademyStateSnapshot> = {}): { before: AcademyStateSnapshot; after: AcademyStateSnapshot } {
    for (let i = 0; i < 600; i++) {
        const before = makeSnapshot(`meet-${i}`, { outingEncounterCandidates: ['mentor-a', 'mentor-b'], ...extra });
        const after = resolveAcademyAction(before, { actionType: 'OUTING' });
        if (after.lastOutingEncounter) return { before, after };
    }
    throw new Error('600 個種子都沒有相遇，檢查 applyOutingEncounter');
}

/** AUTO 模式連續訓練（輪流五維）直到結業或走完指定回合，回傳每個學年末（第 18／36 回合）剛結束後的快照 */
function driveAuto(extra: Partial<AcademyStateSnapshot>, untilTurn = 99): { final: AcademyStateSnapshot; beforeMid: AcademyStateSnapshot } {
    let s = makeSnapshot('year-tally', { controlMode: AcademyControlMode.AUTO, ...extra });
    let beforeMid = s;
    for (let i = 0; i < 60 && !s.graduated && s.currentTurn <= untilTurn; i++) {
        if (s.currentTurn === ACADEMY_YEAR_TURNS) beforeMid = s;
        s = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: ACADEMY_STAT_KEYS[i % ACADEMY_STAT_KEYS.length] });
    }
    return { final: s, beforeMid };
}

export function createAcademyEngineHooksSuite(): TestSuite {
    const suite = new TestSuite('AcademyEngineHooks');

    suite.test('舊快照（沒有任何掛接欄位）訓練與外出後不長出新欄位', () => {
        let s = makeSnapshot('legacy');
        s = resolveAcademyAction(s, TRAIN_STR);
        s = resolveAcademyAction(s, { actionType: 'OUTING' });
        s = resolveAcademyAction(s, { actionType: 'REST' });
        assert.isTrue(s.injury === undefined, '未啟用受傷不長 injury');
        assert.isTrue(s.summerCamp === undefined, '未啟用夏訓不長 summerCamp');
        assert.isTrue(s.lastOutingEncounter === undefined, '未給候選不抽相遇');
        assert.isTrue(s.schoolMentorBond === undefined, '未給候選不寫好感');
    });

    suite.test('舊快照與明確 undefined 欄位結果完全一致（確定性）', () => {
        const a = makeSnapshot('same');
        const b = makeSnapshot('same', { injury: undefined, summerCamp: null, outingEncounterCandidates: [] });
        const ra = resolveAcademyAction(resolveAcademyAction(a, TRAIN_STR), { actionType: 'OUTING' });
        const rb = resolveAcademyAction(resolveAcademyAction(b, TRAIN_STR), { actionType: 'OUTING' });
        assert.equals(ra.stats.str, rb.stats.str, '力量相同');
        assert.equals(ra.energy, rb.energy, '精力相同');
        assert.equals(ra.mood, rb.mood, '心情相同');
        assert.equals(ra.prngSeedHex, rb.prngSeedHex, '種子鏈相同');
    });

    suite.test('啟用受傷後訓練可能扭傷，扭傷當回合不扣回合數', () => {
        const { after } = findSprainedChild();
        assert.equals('sprain', after.injury!.kind, '扭傷');
        assert.equals(ACADEMY_INJURY_RULES.sprain.durationTurns, after.injury!.turnsLeft, '受傷當回合不先扣');
        assert.isTrue(after.chronicles.some((c) => c.kind === 'TRAIN_SPRAIN'), '留下紀事');
    });

    suite.test('受傷擲骰不動引擎種子鏈（啟用前後種子與步數相同）', () => {
        const { before, after } = findSprainedChild();
        const plain = resolveAcademyAction({ ...before, injury: undefined }, TRAIN_STR);
        assert.equals(plain.prngSeedHex, after.prngSeedHex, '種子相同');
        assert.equals(plain.stepIndex, after.stepIndex, '步數相同');
    });

    suite.test('受傷後再訓練一回合，剩餘回合數減 1，傷滿後痊癒', () => {
        const { after } = findSprainedChild();
        let s = resolveAcademyAction(after, { actionType: 'TRAIN', targetStat: 'int' });
        assert.equals(ACADEMY_INJURY_RULES.sprain.durationTurns - 1, s.injury!.turnsLeft, '扣 1 回合');
        for (let i = 1; i < ACADEMY_INJURY_RULES.sprain.durationTurns; i++) {
            s = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: 'int' });
        }
        assert.equals('none', s.injury!.kind, '傷滿痊癒');
        assert.isTrue(s.chronicles.some((c) => c.kind === 'INJURY_HEALED'), '留下痊癒紀事');
    });

    suite.test('受傷時休息（保健室歇息）立刻痊癒', () => {
        const { after } = findSprainedChild();
        const rested = resolveAcademyAction(after, { actionType: 'REST' });
        assert.equals('none', rested.injury!.kind, '休息後痊癒');
        assert.equals(0, rested.injury!.turnsLeft, '回合數歸零');
    });

    suite.test('受傷時療養也痊癒（療養需有負面狀態才能選）', () => {
        const { after } = findSprainedChild();
        const withStatus = { ...after, negativeStatuses: ['低落'] };
        const cured = resolveAcademyAction(withStatus, { actionType: 'RECUPERATE' });
        assert.equals('none', cured.injury!.kind, '療養後痊癒');
    });

    suite.test('受傷時訓練失敗率加 failBonusPct，預覽與結算同源', () => {
        const base = makeSnapshot('fail-rate', { energy: 100 });
        const hurt = { ...base, injury: { kind: 'sprain' as const, turnsLeft: 2 } };
        const clean = previewAcademyTrain(base, 'int', 0);
        const injured = previewAcademyTrain(hurt, 'int', 0);
        const delta = Math.round((injured.failRate - clean.failRate) * 100);
        assert.equals(ACADEMY_INJURY_RULES.sprain.failBonusPct, delta, '失敗率多 20 個百分點');
    });

    suite.test('受傷時指定屬性成長打折，其他屬性不變', () => {
        const base = makeSnapshot('grow-mul', { energy: 100 });
        const hurt = { ...base, injury: { kind: 'sprain' as const, turnsLeft: 2 } };
        const strClean = previewAcademyTrain(base, 'str', 0).gain;
        const strHurt = previewAcademyTrain(hurt, 'str', 0).gain;
        assert.equals(Math.floor((strClean * ACADEMY_INJURY_RULES.sprain.growthMulPct) / 100), strHurt, '力量成長 80%');
        assert.equals(previewAcademyTrain(base, 'int', 0).gain, previewAcademyTrain(hurt, 'int', 0).gain, '智力不受影響');
    });

    suite.test('夏訓進行中每回合記一回合，練滿後不再增加', () => {
        const rules = summerCampRules();
        let s = makeSnapshot('camp-turns', { controlMode: AcademyControlMode.AUTO, summerCamp: startSummerCamp('WU') });
        for (let i = 1; i <= rules.turns; i++) {
            s = resolveAcademyAction(s, { actionType: 'REST' });
            assert.equals(i, s.summerCamp!.turnsDone, `第 ${i} 回合記入`);
        }
        const extra = resolveAcademyAction(s, { actionType: 'REST' });
        assert.equals(rules.turns, extra.summerCamp!.turnsDone, '滿了不再加');
        assert.isTrue(extra.chronicles.some((c) => c.kind === 'SUMMER_CAMP_END'), '留下夏訓結束紀事');
    });

    suite.test('夏訓方針倍率乘進訓練收益，練完後恢復原收益', () => {
        const base = makeSnapshot('camp-gain', { energy: 100 });
        const camp = { ...base, summerCamp: startSummerCamp('WU') };
        const plainGain = previewAcademyTrain(base, 'str', 0).gain;
        const campGain = previewAcademyTrain(camp, 'str', 0).gain;
        assert.equals(applySummerCampGain(plainGain, 'WU', 'str'), campGain, '收益乘方針倍率');
        const done = { ...base, summerCamp: { ...startSummerCamp('WU'), turnsDone: summerCampRules().turns } };
        assert.equals(plainGain, previewAcademyTrain(done, 'str', 0).gain, '練完不再乘倍率');
    });

    suite.test('夏訓欄位無法辨識時視為沒有夏訓，不影響訓練', () => {
        const base = makeSnapshot('camp-bad', { energy: 100 });
        const bad = { ...base, summerCamp: { policy: 'NOPE', turnsDone: 1, outingEventsLeft: 1 } as unknown as AcademyStateSnapshot['summerCamp'] };
        assert.equals(previewAcademyTrain(base, 'str', 0).gain, previewAcademyTrain(bad, 'str', 0).gain, '收益不變');
        const after = resolveAcademyAction(bad, { actionType: 'REST' });
        assert.equals(1, (after.summerCamp as unknown as { turnsDone: number }).turnsDone, '回合數不被動');
    });

    suite.test('外出相遇：好感增量寫入 schoolMentorBond，紀錄寫入 lastOutingEncounter', () => {
        const { after } = findEncounterChild();
        const rec = after.lastOutingEncounter!;
        assert.isTrue(['mentor-a', 'mentor-b'].includes(rec.generalId), '相遇對象來自候選');
        assert.isTrue(rec.favorDelta > 0, '好感增量為正');
        assert.equals(rec.newFavor, after.schoolMentorBond![rec.generalId], '好感寫入快照');
        assert.isTrue(rec.titleKey.length > 0 && rec.lineKey.length > 0, '帶文案 key');
    });

    suite.test('外出相遇：好感在既有基礎上累加，並夾在上限內', () => {
        const { after } = findEncounterChild({ schoolMentorBond: { 'mentor-a': 50, 'mentor-b': 50 } });
        const rec = after.lastOutingEncounter!;
        assert.equals(Math.min(ACADEMY_OUTING_ENCOUNTER_RULES.favor.max, 50 + rec.favorDelta), rec.newFavor, '50 起算累加');
        assert.equals(rec.newFavor >= ACADEMY_OUTING_ENCOUNTER_RULES.favor.bondCandidateAt, rec.bondCandidate, '結緣候選旗標');
    });

    suite.test('外出相遇：同快照重播結果相同（防 SL）', () => {
        const { before, after } = findEncounterChild();
        const again = resolveAcademyAction(before, { actionType: 'OUTING' });
        assert.equals(JSON.stringify(after.lastOutingEncounter), JSON.stringify(again.lastOutingEncounter), '相遇紀錄一致');
        assert.equals(JSON.stringify(after.schoolMentorBond), JSON.stringify(again.schoolMentorBond), '好感一致');
    });

    suite.test('外出相遇：開啟相遇不改外出的精力與心情結算', () => {
        const { before, after } = findEncounterChild();
        const plain = resolveAcademyAction({ ...before, outingEncounterCandidates: undefined }, { actionType: 'OUTING' });
        assert.equals(plain.energy, after.energy, '精力相同');
        assert.equals(plain.mood, after.mood, '心情相同');
    });

    suite.test('外出相遇：沒遇到時清掉上一次的相遇紀錄', () => {
        const stale = { turn: 1, generalId: 'mentor-a', titleKey: 't', lineKey: 'l', favorDelta: 3, newFavor: 3, bondCandidate: false };
        for (let i = 0; i < 600; i++) {
            const before = makeSnapshot(`miss-${i}`, { outingEncounterCandidates: ['mentor-a'], lastOutingEncounter: stale });
            const after = resolveAcademyAction(before, { actionType: 'OUTING' });
            if (after.lastOutingEncounter === null) {
                assert.isTrue(after.schoolMentorBond === undefined, '沒遇到不寫好感');
                return;
            }
        }
        throw new Error('600 個種子都遇到相遇，機率異常');
    });

    suite.test('學年累計：訓練記該維次數，缺值（舊存檔）不長欄位', () => {
        const on = resolveAcademyAction(makeSnapshot('tally-on', { yearTrainByStat: {} }), TRAIN_STR);
        assert.equals(1, on.yearTrainByStat!.str, '力量記一次');
        const off = resolveAcademyAction(makeSnapshot('tally-off'), TRAIN_STR);
        assert.isTrue(off.yearTrainByStat === undefined && off.yearRingByStat === undefined, '未啟用不長累計欄位');
    });

    suite.test('第 18 回合結束先女神祈禱：五維只增不減、祈禱入帳、累計歸零', () => {
        const { final, beforeMid } = driveAuto({ yearTrainByStat: {} }, ACADEMY_YEAR_TURNS);
        assert.equals(1, final.goddessPrayer!.results.length, '只祈禱一次');
        assert.equals(1, final.goddessPrayer!.results[0].year, '第 1 學年');
        for (const k of ACADEMY_STAT_KEYS) assert.isTrue(final.stats[k] >= beforeMid.stats[k], `${k} 不減`);
        assert.equals(0, Object.keys(final.yearTrainByStat!).length, '新學年累計歸零');
        assert.isTrue(final.chronicles.some((c) => c.kind === 'GODDESS_PRAYER'), '留下祈禱紀事');
    });

    suite.test('結業年也祈禱，兩學年各一次，結業評級用祈禱後五維', () => {
        const { final } = driveAuto({ yearTrainByStat: {} });
        assert.isTrue(final.graduated, '走完結業');
        assert.equals(2, final.goddessPrayer!.results.length, "兩學年各一次");
        assert.isTrue(final.goddessPrayer!.results[1].isFinalYear === true, "第二學年為結業年");
        const grade = academyGradeOf(final.stats, midtermMissRatingDeduction(final.midtermMissed));
        const last = final.chronicles.filter((c) => c.kind === 'GODDESS_PRAYER').pop()!;
        assert.equals(grade, last.descArgs?.[1], '祈禱紀事的評級（descArgs[1]）與祈禱後五維算出的一致');
    });

    suite.test('沒啟用學年累計的舊快照走完結業也不祈禱，五維路徑不變', () => {
        const { final } = driveAuto({});
        assert.isTrue(final.graduated, '走完結業');
        assert.isTrue(final.goddessPrayer === undefined, '不祈禱');
        assert.isTrue(final.yearTrainByStat === undefined, '不長累計');
    });

    suite.test('審查 H2：同學年重進回傳第一次的結果，不重算也不重領', () => {
        const { final } = driveAuto({ yearTrainByStat: {} }, ACADEMY_YEAR_TURNS);
        const first = final.goddessPrayer!.results[0];
        const again = settleYearEndPrayer(final, { year: 1, mentors: [] });
        assert.equals(JSON.stringify(first), JSON.stringify(again.prayer), '回傳第一次的結果');
        assert.isTrue(again.snapshot === final, '快照原樣');
        assert.equals(1, again.snapshot.goddessPrayer!.results.length, '沒有重領');
    });

    suite.test('enginewire2：學堂等級減失敗率（百分點），下限 0，0 級不變', () => {
        let sawReduced = false;
        let sawFloor = false;
        for (let energy = 0; energy <= 100; energy += 5) {
            const base = makeSnapshot('fail-rate', { energy });
            const f0 = previewAcademyTrain(base, 'str', 0).failRate;
            assert.equals(f0, previewAcademyTrain({ ...base, facilityLevel: 0 }, 'str', 0).failRate, '0 級不變');
            for (let level = 1; level <= 5; level++) {
                const f = previewAcademyTrain({ ...base, facilityLevel: level }, 'str', 0).failRate;
                const expected = Math.max(0, f0 - failRateReductionOf(level) / 100);
                assert.isTrue(Math.abs(f - expected) < 1e-9, `energy ${energy} level ${level}：${f} 應為 ${expected}`);
                assert.isTrue(f >= 0, '下限 0');
                if (f0 - failRateReductionOf(level) / 100 > 0.001 && failRateReductionOf(level) > 0) sawReduced = true;
                if (f0 > 0 && f === 0) sawFloor = true;
            }
        }
        assert.isTrue(sawReduced, '至少一組真的降了失敗率');
        assert.isTrue(sawFloor, '至少一組降到 0 下限');
    });

    suite.test('enginewire2：每回合結束把五維總分追加到 turnTotalHistory（舊檔缺值從空開始）', () => {
        let s = makeSnapshot('hist');
        assert.isTrue(s.turnTotalHistory === undefined, '舊快照缺值');
        for (let i = 0; i < 3; i++) {
            s = resolveAcademyAction(s, TRAIN_STR);
            const total = ACADEMY_STAT_KEYS.reduce((sum, k) => sum + s.stats[k], 0);
            assert.equals(i + 1, s.turnTotalHistory!.length, `第 ${i + 1} 回合後筆數`);
            assert.equals(total, s.turnTotalHistory![i], '最新一筆等於當下五維總分');
        }
    });

    suite.test('enginewire2：turnTotalHistory 上限 36 筆，只留最新', () => {
        const old = Array.from({ length: 36 }, (_, i) => 100 + i);
        const s = resolveAcademyAction(makeSnapshot('hist-cap', { turnTotalHistory: old }), TRAIN_STR);
        assert.equals(36, s.turnTotalHistory!.length, '維持 36 筆');
        assert.equals(101, s.turnTotalHistory![0], '最舊一筆被擠掉');
        assert.equals(ACADEMY_STAT_KEYS.reduce((sum, k) => sum + s.stats[k], 0), s.turnTotalHistory![35], '最新在尾端');
    });

    suite.test('enginewire2：外出相遇把好感寫入指令與冪等鍵記進快照', () => {
        const { after } = findEncounterChild();
        const rec = after.lastOutingEncounter!;
        assert.equals(1, after.outingBondFavorWrites!.length, '一條好感寫入');
        assert.equals(rec.generalId, after.outingBondFavorWrites![0].generalId, '對象一致');
        assert.equals(rec.favorDelta, after.outingBondFavorWrites![0].giftValue, '增量一致');
        assert.equals(1, after.outingBondWriteKeys!.length, '一把冪等鍵');
    });

    suite.test('enginewire2：重入安全，同一筆相遇再記一次不會重複寫入', () => {
        const { after } = findEncounterChild();
        const again = recordAcademyOutingBond(recordAcademyOutingBond(after));
        assert.equals(1, again.outingBondFavorWrites!.length, '沒有重複');
        assert.equals(JSON.stringify(after.outingBondWriteKeys), JSON.stringify(again.outingBondWriteKeys), '冪等鍵不變');
    });

    suite.test('enginewire2：沒有相遇或舊快照時不長出羈絆欄位', () => {
        let s = makeSnapshot('no-meet');
        s = resolveAcademyAction(s, { actionType: 'OUTING' });
        assert.isTrue(s.outingBondFavorWrites === undefined, '不長寫入欄位');
        assert.isTrue(s.outingBondWriteKeys === undefined, '不長鍵欄位');
    });

    // ---- burstcalib：傳承爆發回合讀設定並接進引擎 ----
    const burstInput = (): NonNullable<AcademyStateSnapshot['lineageBurst']> => ({
        policy: 'steady',
        saveSeed: 4242,
        childKey: 'kid#1',
        contributors: [
            { sourceId: 'T1', role: 'teacher', attr: 'int', compatTotal: 0, hasSecret: true },
            { sourceId: 'G1', role: 'grand', attr: 'str', compatTotal: 0, hasSecret: false },
        ],
    });
    const REST = { actionType: 'REST' as const };

    suite.test('burstcalib：傳承爆發設定檔回合為第 10、28 回合，共兩次（12/11 使用者裁定）', () => {
        assert.equals(2, burstConfigRaw.burstRounds.length, '12/11 裁定：爆發兩次');
        assert.equals(10, burstConfigRaw.burstRounds[0], '第一次第 10 回合');
        assert.equals(28, burstConfigRaw.burstRounds[1], '第二次第 28 回合');
    });

    suite.test('burstcalib：第 10 回合有爆發資料時結算，屬性增加、記進 burstState 與編年', () => {
        const base = makeSnapshot('burst-10', { currentTurn: 10 });
        const control = resolveAcademyAction(base, REST);
        const after = resolveAcademyAction({ ...base, lineageBurst: burstInput() }, REST);
        assert.isTrue(after.burstState !== undefined, '有 burstState');
        assert.equals(JSON.stringify([10]), JSON.stringify(after.burstState!.done), '第 10 回合已爆發');
        assert.isTrue(after.burstState!.triggered >= 1, 'steady 方針保底至少一次');
        const gain = ACADEMY_STAT_KEYS.reduce((sum, k) => sum + after.stats[k] - control.stats[k], 0);
        assert.isTrue(gain >= 8, `屬性總增加至少 8，實得 ${gain}`);
        assert.isTrue(after.chronicles.some((c) => c.kind === 'LINEAGE_BURST'), '編年有傳承爆發');
    });

    suite.test('burstcalib：不是爆發回合（舊 13 回合）或沒有爆發資料時完全不動', () => {
        const at13 = resolveAcademyAction(makeSnapshot('burst-13', { currentTurn: 13, lineageBurst: burstInput() }), REST);
        assert.isTrue(at13.burstState === undefined, '第 13 回合不爆發');
        const old = resolveAcademyAction(makeSnapshot('burst-old', { currentTurn: 10 }), REST);
        assert.isTrue(old.burstState === undefined, '舊快照沒有爆發資料就不長欄位');
    });

    suite.test('burstcalib：同一回合已爆發過不重複結算', () => {
        const base = makeSnapshot('burst-dup', { currentTurn: 10, lineageBurst: burstInput() });
        const once = resolveAcademyAction(base, REST);
        const again = resolveAcademyAction({ ...once, currentTurn: 10, pendingInterrupt: null, interruptOptions: [] }, REST);
        assert.equals(once.burstState!.triggered, again.burstState!.triggered, '觸發數不變');
        assert.equals(1, again.burstState!.history.length, '只有一筆');
    });

    suite.test('【新規則】受傷時失敗率 +20 點再扣該段成功率修正（手算：max(0, 基礎+20−修正)）', () => onNewMoodRules(() => {
        // 基礎失敗率＝0.6×((70−精力)/70)²；精力 100 為 0，精力 30 為 0.6×(40/70)²＝0.1959
        // 心情段修正：極差 −20、差 −10、普通 0、好 +10、極好 +20（academy-mood.json trainSuccessModPct）；失敗率＝max(0, 基礎 − 修正/100)
        const rows: Array<{ energy: number; mood: number; clean: number; hurt: number }> = [
            { energy: 100, mood: 45, clean: 0, hurt: 0.2 },        // 普通：0 → 0+0.2
            { energy: 100, mood: 60, clean: 0, hurt: 0.1 },        // 好 +10：max(0,0−0.1)=0；max(0,0.2−0.1)=0.1
            { energy: 100, mood: 5, clean: 0.2, hurt: 0.4 },       // 極差 −20：0+0.2；0.2+0.2
            { energy: 30, mood: 45, clean: 0.1959, hurt: 0.3959 }, // 普通：0.1959；+0.2
            { energy: 30, mood: 80, clean: 0, hurt: 0.1959 },      // 極好 +20：max(0,0.1959−0.2)=0；0.1959+0.2−0.2
        ];
        for (const r of rows) {
            const base = { ...makeSnapshot('fail-rate-new', { energy: r.energy }), mood: r.mood };
            const hurt = { ...base, injury: { kind: 'sprain' as const, turnsLeft: 2 } };
            const tag = `精力${r.energy} 心情${r.mood}`;
            assert.isTrue(Math.abs(previewAcademyTrain(base, 'int', 0).failRate - r.clean) < 0.001, `${tag} 無傷失敗率`);
            assert.isTrue(Math.abs(previewAcademyTrain(hurt, 'int', 0).failRate - r.hurt) < 0.001, `${tag} 受傷失敗率`);
        }
    }));

    return pinLegacyMood(suite, ["受傷時訓練失敗率加 failBonusPct"]);
}
