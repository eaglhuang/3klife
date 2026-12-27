/**
 * AcademyTrainingEngine — 學府培育總控與防 SL 確定性引擎（doc_spec_0302 TC-CORE-01～03，PROG-2-1902）
 *
 * Unity 對照：EditMode Test 直接跑純 C# 狀態機，不開場景。
 */
import aptitudeJsonForGolden from '../assets/resources/data/academy-aptitude.json';
import { assert, TestSuite } from './TestRunner';
import { CHALLENGE_AFFIX_CONFIG, SEASON_CHALLENGE_RULES, challengeTrainGainPct } from '../assets/scripts/core/systems/nurture/AcademyChallengeAffix';
import { AcademyRng, deriveAcademyRootSeed } from '../assets/scripts/core/systems/nurture/AcademyDeterministicRng';
import {
    ACADEMY_GROWTH_RULES,
    clampMood,
    dueSeasonEventIndex,
    midtermGoalMet,
    moodGainPct,
    moodTierOf,
    seasonEventDrawTurn,
    seasonIndexOf,
} from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    ACADEMY_GENERIC_RITE_OPTIONS,
    ACADEMY_TUNING,
    AcademyActionError,
    academyStatTotal,
    clampAcademyStats,
    createAcademySnapshot,
    failureRateForVigor,
    resolveAcademyAction,
    previewAcademyTrain,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import {
    AcademyAntiSLManager,
    AcademySaveRecord,
    AcademyStorageError,
    IAcademySaveStore,
} from '../assets/scripts/core/systems/nurture/AcademyAntiSLManager';
import {
    ACADEMY_STAT_CAP,
    ACADEMY_STAT_KEYS,
    ACADEMY_STAT_TOTAL_CAP,
    AcademyActionPayload,
    AcademyControlMode,
    AcademyId,
    AcademyStateSnapshot,
    AcademyStatKey,
    IAcademyGimmickHandler,
    academyPhaseOf,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_EXAM_ANECDOTE_DATA } from '../assets/scripts/core/systems/nurture/AcademyExamAnecdote';
import { ACADEMY_MOOD_STAGES, ACADEMY_MOOD_STAGE_RULES, recoverOnRestP1 } from '../assets/scripts/core/systems/nurture/AcademyMood';

/** 在指定的五段心情開關下跑（結束一定還原），讓舊三段測試與五段測試並存 */
function withMoodStages<T>(enabled: boolean, fn: () => T): T {
    const prev = ACADEMY_MOOD_STAGES.enabled;
    const p1 = ACADEMY_MOOD_STAGE_RULES.p1;
    const saved = { drop: p1.trainSuccessDropPct, up: p1.turnUpPct, down: p1.turnDownPct, rise: p1.restNormalRisePct };
    ACADEMY_MOOD_STAGES.enabled = enabled;
    // P1 隨機項（成功後掉段、每回合起伏、普通休息升段）在這裡全關，讓既有心情斷言保持確定；P1 本身另有專測
    p1.trainSuccessDropPct = 0; p1.turnUpPct = 0; p1.turnDownPct = 0; p1.restNormalRisePct = 0;
    try { return fn(); } finally {
        ACADEMY_MOOD_STAGES.enabled = prev;
        p1.trainSuccessDropPct = saved.drop; p1.turnUpPct = saved.up; p1.turnDownPct = saved.down; p1.restNormalRisePct = saved.rise;
    }
}

const ADMISSION = {
    worldSeed: 'world-alpha',
    clanUuid: 'clan-001',
    childId: 'child-zhao',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
};

/** 記憶體存檔，可模擬寫入失敗；以 JSON 往返模擬落盤 */
class MemoryStore implements IAcademySaveStore {
    data: string | null = null;
    failNext = false;
    write(record: AcademySaveRecord): void {
        if (this.failNext) {
            this.failNext = false;
            throw new Error('disk full');
        }
        this.data = JSON.stringify(record);
    }
    read(): AcademySaveRecord | null {
        return this.data ? JSON.parse(this.data) as AcademySaveRecord : null;
    }
}

/** 測試用 Gimmick：用種子決定彩圈，練智力有機會爆 200% */
const LUCKY_GIMMICK: IAcademyGimmickHandler = {
    academyId: AcademyId.YINGCHUAN,
    initGimmickState: () => ({ shards: 0 }),
    onTurnStart: () => undefined,
    onTrain: (state, target, rng) => {
        const hit = target === 'int' && rng.chance(1, 3, 'test-resonance');
        state.gimmickStatePayload.shards = (state.gimmickStatePayload.shards as number) + 1;
        return { statBonusPct: hit ? 200 : 100, extraEnergyCost: 0, gimmickLogs: [] };
    },
    onTurnEnd: () => undefined,
};

/** 固定動作序列：精力不足就休息，否則輪流練五維；遇打斷取第一個候選 */
function nextAction(state: AcademyStateSnapshot): AcademyActionPayload {
    if (state.pendingInterrupt) return { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] };
    if (state.energy < 25) return { actionType: 'REST' };
    const target: AcademyStatKey = ACADEMY_STAT_KEYS[state.currentTurn % ACADEMY_STAT_KEYS.length];
    return { actionType: 'TRAIN', targetStat: target };
}

function runToGraduation(start: AcademyStateSnapshot, gimmick?: IAcademyGimmickHandler): AcademyStateSnapshot {
    let state = start;
    for (let guard = 0; guard < 200 && !state.graduated; guard++) {
        state = resolveAcademyAction(state, nextAction(state), gimmick);
    }
    return state;
}

type GoldenPin = Record<string, { stats: Record<string, number>; turn: number; energy: number; chronicles: number }>;

/** 固定輸入的全程結果與課程卡預覽總和比對（開啟與關閉兩組釘值共用，只換期望值） */
function checkGoldenPins(golden: GoldenPin, expectedSum: number, sumMsg: string): void {
    for (const ws of Object.keys(golden)) {
        let st = createAcademySnapshot({ ...ADMISSION, worldSeed: ws, controlMode: AcademyControlMode.AUTO });
        for (let g = 0; g < 200 && !st.graduated; g++) {
            if (st.pendingInterrupt) st = resolveAcademyAction(st, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: st.interruptOptions[0] });
            else if (st.energy < 25) st = resolveAcademyAction(st, { actionType: 'REST' });
            else st = resolveAcademyAction(st, { actionType: 'TRAIN', targetStat: ACADEMY_STAT_KEYS[st.currentTurn % 5] });
        }
        const want = golden[ws];
        for (const k of ACADEMY_STAT_KEYS) assert.equals(want.stats[k], st.stats[k], `${ws} ${k}`);
        assert.equals(want.turn, st.currentTurn, `${ws} 回合`);
        assert.equals(want.energy, st.energy, `${ws} 精力`);
        assert.equals(want.chronicles, st.chronicles.length, `${ws} 紀錄數`);
    }
    let sum = 0;
    for (const ws of ['world-alpha', 'world-beta', 'world-gamma']) {
        for (const turn of [1, 19, 28, 40]) {
            const s0 = { ...createAcademySnapshot({ ...ADMISSION, worldSeed: ws, controlMode: AcademyControlMode.MANUAL }), currentTurn: turn, energy: 80 };
            for (const k of ACADEMY_STAT_KEYS) {
                sum += previewAcademyTrain(s0, k, 0).gain;
                sum += previewAcademyTrain(s0, k, 25).gain;
            }
        }
    }
    assert.equals(expectedSum, sum, sumMsg);
}

export function createAcademyTrainingEngineSuite(): TestSuite {
    const suite = new TestSuite('AcademyTrainingEngine (學府總控與防 SL PROG-2-1902)');

    suite.test('根種子：同輸入同種子，任一欄位不同就變', () => {
        const a = deriveAcademyRootSeed('w', 'c', 'k', AcademyId.YINGCHUAN, 1);
        assert.equals(64, a.length);
        assert.equals(a, deriveAcademyRootSeed('w', 'c', 'k', AcademyId.YINGCHUAN, 1));
        assert.notEquals(a, deriveAcademyRootSeed('w', 'c', 'k', AcademyId.YINGCHUAN, 2));
        assert.notEquals(a, deriveAcademyRootSeed('w', 'c', 'k', AcademyId.YOUZHOU, 1));
        assert.notEquals(a, deriveAcademyRootSeed('w2', 'c', 'k', AcademyId.YINGCHUAN, 1));
    });

    suite.test('種子鏈：存下 (seed, step) 後重建，後續序列完全相同', () => {
        const rng = new AcademyRng(deriveAcademyRootSeed('w', 'c', 'k', AcademyId.YINGCHUAN, 1));
        for (let i = 0; i < 7; i++) rng.nextUint32('warmup');
        const resumed = new AcademyRng(rng.seedHex, rng.stepIndex);
        for (let i = 0; i < 20; i++) {
            assert.equals(rng.nextInt(1000, 'x'), resumed.nextInt(1000, 'x'));
        }
        assert.equals(rng.stepIndex, resumed.stepIndex);
    });

    suite.test('整數取樣：nextInt 在範圍內、pickWeighted 不選權重 0、非法輸入報錯', () => {
        const rng = new AcademyRng(deriveAcademyRootSeed('w', 'c', 'k', AcademyId.YINGCHUAN, 1));
        for (let i = 0; i < 200; i++) {
            assert.inRange(rng.nextInt(7, 'r'), 0, 6);
            assert.notEquals(1, rng.pickWeighted([3, 0, 5], 'w'));
        }
        assert.isTrue(rng.chance(5, 5, 'c'));
        assert.isFalse(rng.chance(0, 5, 'c'));
        assert.throws(() => rng.nextInt(0, 'r'));
        assert.throws(() => rng.pickWeighted([0, 0], 'w'));
        assert.throws(() => rng.pickWeighted([1.5], 'w'));
        assert.throws(() => new AcademyRng('not-hex'));
    });

    suite.test('時鐘分期：1~12 建基、13~24 造詣、25~36 大成', () => {
        assert.equals('FOUNDATION', academyPhaseOf(12));
        assert.equals('MASTERY', academyPhaseOf(13));
        assert.equals('MASTERY', academyPhaseOf(24));
        assert.equals('CULMINATION', academyPhaseOf(25));
    });

    suite.test('TC-CORE-01：同一入學與同一動作序列，36 回合結果逐位元相同', () => {
        const first = runToGraduation(createAcademySnapshot(ADMISSION, LUCKY_GIMMICK), LUCKY_GIMMICK);
        const second = runToGraduation(createAcademySnapshot(ADMISSION, LUCKY_GIMMICK), LUCKY_GIMMICK);
        assert.isTrue(first.graduated);
        assert.equals(JSON.stringify(first), JSON.stringify(second));
        const other = runToGraduation(createAcademySnapshot({ ...ADMISSION, childId: 'child-other' }, LUCKY_GIMMICK), LUCKY_GIMMICK);
        assert.notEquals(first.prngSeedHex, other.prngSeedHex);
    });

    suite.test('打斷點：第 18 回合前期中考評、第 27 回合前弱冠禮、36 回合後結業', () => {
        let state = createAcademySnapshot(ADMISSION);
        const seen: string[] = [];
        for (let guard = 0; guard < 200 && !state.graduated; guard++) {
            if (state.pendingInterrupt && state.pendingInterrupt !== 'SEASON_EVENT') seen.push(`${state.pendingInterrupt}@${state.currentTurn}`);
            state = resolveAcademyAction(state, nextAction(state));
        }
        assert.equals('MIDTERM@18,COMING_OF_AGE@27,GRADUATION@36', seen.join(','));
        assert.equals('STRENGTH', state.midtermPolicy);
        // 季初機遇（PROG-2-11600）會先習得一門戰法，弱冠禮的泛用戰法接在其後
        assert.isTrue(state.learnedTactics.indexOf(ACADEMY_GENERIC_RITE_OPTIONS[0]) >= 0);
        // 訓練失敗的紀錄會穿插在里程碑之間，這裡只看打斷點本身的紀錄（結業時另有一筆 SCHOOL_EVENT 考場趣聞，預設開，一併排除）
        const milestones = ['TRAIN_FAILED', 'SEASON_EVENT', 'MIDTERM_MET', 'MIDTERM_MISSED', 'TALENT_AWAKEN', 'TRAIN_SPRAIN', 'INJURY_HEALED', 'GODDESS_PRAYER', 'OPPORTUNITY_GRANTED', 'MASTER_HINT', 'SCHOOL_EVENT'];
        assert.equals('MIDTERM_CHOICE,COMING_OF_AGE,GRADUATION', state.chronicles.map((c) => c.kind).filter((k) => milestones.indexOf(k as string) < 0).join(','));
    });

    suite.test('有打斷點時只接受 RESOLVE_INTERRUPT，選項必須在候選中', () => {
        let state = createAcademySnapshot(ADMISSION);
        while (state.pendingInterrupt !== 'MIDTERM') state = resolveAcademyAction(state, nextAction(state));
        const waiting = state;
        assert.throws(() => resolveAcademyAction(waiting, { actionType: 'TRAIN', targetStat: 'int' }));
        assert.throws(() => resolveAcademyAction(waiting, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'NOPE' }));
        const resolved = resolveAcademyAction(waiting, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'NOURISH' });
        assert.equals(null, resolved.pendingInterrupt);
        assert.equals(18, resolved.currentTurn);
        assert.equals('MIDTERM', waiting.pendingInterrupt, '輸入快照不得被改動');
    });

    suite.test('重大共鳴（≥180%）在半自動下強制打斷，見證後才繼續', () => {
        let state = createAcademySnapshot({ ...ADMISSION, controlMode: AcademyControlMode.SEMI_AUTO }, LUCKY_GIMMICK);
        let found = false;
        for (let guard = 0; guard < 200 && !state.graduated; guard++) {
            if (state.pendingInterrupt === 'RESONANCE') {
                found = true;
                assert.throws(() => resolveAcademyAction(state, { actionType: 'REST' }, LUCKY_GIMMICK));
                break;
            }
            const action: AcademyActionPayload = state.pendingInterrupt
                ? { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] }
                : state.energy < 25 ? { actionType: 'REST' } : { actionType: 'TRAIN', targetStat: 'int' };
            state = resolveAcademyAction(state, action, LUCKY_GIMMICK);
        }
        assert.isTrue(found, '固定種子下應出現重大共鳴');
        assert.contains(state.chronicles.map((c) => c.kind).join(','), 'RESONANCE');
    });

    suite.test('AUTO 模式：打斷點由引擎代選，一路跑完不需處理', () => {
        let state = createAcademySnapshot({ ...ADMISSION, controlMode: AcademyControlMode.AUTO });
        for (let guard = 0; guard < 200 && !state.graduated; guard++) {
            assert.equals(null, state.pendingInterrupt);
            state = resolveAcademyAction(state, state.energy < 25 ? { actionType: 'REST' } : { actionType: 'TRAIN', targetStat: 'int' });
        }
        assert.isTrue(state.graduated);
    });

    suite.test('代管效率與學府特化：潁川練智力，手動多於半自動多於自動', () => {
        const gainOf = (mode: AcademyControlMode, stat: AcademyStatKey) => {
            const start = createAcademySnapshot({ ...ADMISSION, controlMode: mode });
            return resolveAcademyAction(start, { actionType: 'TRAIN', targetStat: stat }).stats[stat] - start.stats[stat];
        };
        const manual = gainOf(AcademyControlMode.MANUAL, 'int');
        assert.isTrue(manual >= gainOf(AcademyControlMode.SEMI_AUTO, 'int'));
        assert.isTrue(gainOf(AcademyControlMode.SEMI_AUTO, 'int') > gainOf(AcademyControlMode.AUTO, 'int'));
        assert.isTrue(manual > gainOf(AcademyControlMode.MANUAL, 'str'), '潁川智力 +30% 應高於無加成的武力');
    });

    suite.test('精力（規格 §27-28）：訓練隨機扣 15～25、休息隨機回 40～60；多種子下都在區間內且會變動', () => {
        const { min: costMin, max: costMax } = ACADEMY_GROWTH_RULES.energy.trainCost;
        const { min: gainMin, max: gainMax } = ACADEMY_GROWTH_RULES.energy.restGain;
        const costs = new Set<number>();
        const gains = new Set<number>();
        for (let i = 0; i < 40; i++) {
            const start = createAcademySnapshot({ ...ADMISSION, worldSeed: `energy-seed-${i}` });
            const trained = resolveAcademyAction(start, { actionType: 'TRAIN', targetStat: 'int' });
            const cost = start.energy - trained.energy;
            assert.isTrue(cost >= costMin && cost <= costMax, `訓練扣 ${cost} 超出 ${costMin}～${costMax}`);
            costs.add(cost);
            // 低精力起點，避免碰到 100 上限
            const low = { ...start, energy: 10 };
            const rested = resolveAcademyAction(low, { actionType: 'REST' });
            const gain = rested.energy - low.energy;
            assert.isTrue(gain >= gainMin && gain <= gainMax, `休息回 ${gain} 超出 ${gainMin}～${gainMax}`);
            gains.add(gain);
        }
        assert.isTrue(costs.size > 1, '訓練扣精力應隨機變動');
        assert.isTrue(gains.size > 1, '休息回精力應隨機變動');
    });

    suite.test('精力：同一入學（同種子）重算結果一致，不因重新載入而改變', () => {
        const start = createAcademySnapshot(ADMISSION);
        const a = resolveAcademyAction(start, { actionType: 'TRAIN', targetStat: 'int' });
        const b = resolveAcademyAction(start, { actionType: 'TRAIN', targetStat: 'int' });
        assert.equals(a.energy, b.energy);
    });

    suite.test('TC-CORE-03：作弊級彩圈下，單項 ≤500、總量 ≤2000', () => {
        const cheat: IAcademyGimmickHandler = { ...LUCKY_GIMMICK, onTrain: () => ({ statBonusPct: 5000, extraEnergyCost: -100, gimmickLogs: [] }) };
        // 只驗訓練路徑的上限：女神祈禱（每維 ≤500、未夾總量 2000）另有測試，這裡不掛學年累計
        const { yearTrainByStat: _t, yearRingByStat: _r, ...noTally } = createAcademySnapshot({ ...ADMISSION, controlMode: AcademyControlMode.AUTO }, cheat);
        let state = noTally as AcademyStateSnapshot;
        for (let guard = 0; guard < 200 && !state.graduated; guard++) {
            state = resolveAcademyAction(state, { actionType: 'TRAIN', targetStat: ACADEMY_STAT_KEYS[guard % 5] }, cheat);
            for (const key of ACADEMY_STAT_KEYS) assert.isTrue(state.stats[key] <= ACADEMY_STAT_CAP);
            assert.isTrue(academyStatTotal(state.stats) <= ACADEMY_STAT_TOTAL_CAP);
        }
        assert.equals(ACADEMY_STAT_TOTAL_CAP, academyStatTotal(state.stats));
        const clamped = clampAcademyStats({ str: 900, lea: 600, int: 500, pol: 500, cha: 500 });
        assert.equals(ACADEMY_STAT_TOTAL_CAP, academyStatTotal(clamped));
        assert.equals(ACADEMY_STAT_CAP, clamped.str);
    });

    suite.test('GIMMICK_INTERACT：沒有專屬互動的學府拒收', () => {
        assert.throws(() => resolveAcademyAction(createAcademySnapshot(ADMISSION), { actionType: 'GIMMICK_INTERACT' }));
        const err = (() => { try { resolveAcademyAction(createAcademySnapshot(ADMISSION), { actionType: 'GIMMICK_INTERACT' }); } catch (e) { return e; } return null; })();
        assert.isTrue(err instanceof AcademyActionError);
    });

    suite.test('原子落盤：寫入失敗丟 AcademyStorageError，存檔停在原狀', () => {
        const store = new MemoryStore();
        const mgr = new AcademyAntiSLManager(store);
        mgr.begin(createAcademySnapshot(ADMISSION));
        const before = store.data;
        store.failNext = true;
        assert.throws(() => mgr.commit({ actionType: 'TRAIN', targetStat: 'int' }));
        assert.equals(before, store.data);
        const err = (() => { store.failNext = true; try { mgr.commit({ actionType: 'REST' }); } catch (e) { return e; } return null; })();
        assert.isTrue(err instanceof AcademyStorageError);
    });

    suite.test('未確認不得再提交；確認後計數歸零', () => {
        const store = new MemoryStore();
        const mgr = new AcademyAntiSLManager(store);
        mgr.begin(createAcademySnapshot(ADMISSION));
        mgr.commit({ actionType: 'TRAIN', targetStat: 'int' });
        assert.throws(() => mgr.commit({ actionType: 'REST' }));
        assert.equals(0, mgr.acknowledge().sessionCrashCounter);
        assert.equals(3, mgr.commit({ actionType: 'REST' }).currentTurn);
    });

    suite.test('TC-CORE-02：期中考評等待時中斷，重啟停在第 18 回合待選，計數 +1', () => {
        const store = new MemoryStore();
        const mgr = new AcademyAntiSLManager(store);
        mgr.begin(createAcademySnapshot(ADMISSION));
        let state = mgr.recover()!.snapshot;
        while (state.pendingInterrupt !== 'MIDTERM') {
            state = mgr.commit(nextAction(state));
            if (state.pendingInterrupt !== 'MIDTERM') mgr.acknowledge();
        }
        // 進程中斷：不呼叫 acknowledge，直接用同一份存檔重建
        const restarted = new AcademyAntiSLManager(store).recover()!;
        assert.isTrue(restarted.recovered);
        assert.equals(18, restarted.snapshot.currentTurn);
        assert.equals('MIDTERM', restarted.snapshot.pendingInterrupt);
        assert.equals(1, restarted.snapshot.sessionCrashCounter);
        assert.isFalse(restarted.warning);
    });

    suite.test('殺進程重開：結果與中斷前完全相同，無法重刷', () => {
        const store = new MemoryStore();
        const mgr = new AcademyAntiSLManager(store, LUCKY_GIMMICK);
        mgr.begin(createAcademySnapshot(ADMISSION, LUCKY_GIMMICK));
        const shown = mgr.commit({ actionType: 'TRAIN', targetStat: 'int' });
        const again = new AcademyAntiSLManager(store, LUCKY_GIMMICK).recover()!;
        assert.equals(JSON.stringify(shown.stats), JSON.stringify(again.snapshot.stats));
        assert.equals(shown.prngSeedHex, again.snapshot.prngSeedHex);
    });

    suite.test('連續中斷：第 2 次警告，第 3 次保底結算（+5、精力 -20、鎖 2 回合彩圈）', () => {
        const store = new MemoryStore();
        const mgr = new AcademyAntiSLManager(store);
        const start = createAcademySnapshot(ADMISSION);
        mgr.begin(start);
        mgr.commit({ actionType: 'TRAIN', targetStat: 'int' });
        const r1 = new AcademyAntiSLManager(store).recover()!;
        const r2 = new AcademyAntiSLManager(store).recover()!;
        const r3 = new AcademyAntiSLManager(store).recover()!;
        assert.isFalse(r1.warning);
        assert.isTrue(r2.warning);
        assert.isFalse(r2.penalized);
        assert.isTrue(r3.penalized);
        assert.equals(3, r3.snapshot.sessionCrashCounter);
        assert.equals(start.stats.int + ACADEMY_TUNING.abuseFloorGain, r3.snapshot.stats.int);
        // 訓練扣 15～25（隨機），之後保底扣 abuseEnergyPenalty
        const { min: costMin, max: costMax } = ACADEMY_GROWTH_RULES.energy.trainCost;
        assert.isTrue(r3.snapshot.energy >= 100 - costMax - ACADEMY_TUNING.abuseEnergyPenalty);
        assert.isTrue(r3.snapshot.energy <= 100 - costMin - ACADEMY_TUNING.abuseEnergyPenalty);
        assert.equals(ACADEMY_TUNING.abuseResonanceLockTurns, r3.snapshot.resonanceLockTurns);
        const r4 = new AcademyAntiSLManager(store).recover()!;
        assert.equals(JSON.stringify(r3.snapshot.stats), JSON.stringify(r4.snapshot.stats), '再中斷也不會變好');
        assert.equals(0, new AcademyAntiSLManager(store).acknowledge().sessionCrashCounter);
    });

    suite.test('訓練失敗率連續曲線：≥70 為 0；0 為 60%；精力越低越高（PROG-2-12570，provisional）', () => {
        assert.equals(0, failureRateForVigor(100));
        assert.equals(0, failureRateForVigor(70));
        assert.isTrue(Math.abs(failureRateForVigor(0) - 0.6) < 1e-9);
        // 舊分段在 70／30 有跳變；新曲線在 30 與 70 附近都是連續值
        assert.isTrue(Math.abs(failureRateForVigor(50) - 0.6 * (20 / 70) ** 2) < 1e-9);
        assert.isTrue(Math.abs(failureRateForVigor(30) - 0.6 * (40 / 70) ** 2) < 1e-9);
        assert.isTrue(Math.abs(failureRateForVigor(15) - 0.6 * (55 / 70) ** 2) < 1e-9);
    });

    suite.test('訓練失敗率在 0～100 全區間連續、單調不增，相鄰整數精力無跳變', () => {
        let prev = failureRateForVigor(0);
        let maxStep = 0;
        for (let v = 1; v <= 100; v++) {
            const cur = failureRateForVigor(v);
            assert.isTrue(cur <= prev + 1e-12, `精力 ${v} 的失敗率不應高於 ${v - 1}`);
            maxStep = Math.max(maxStep, prev - cur);
            prev = cur;
        }
        // 舊分段在 30 處單步跳 0.05、70 處跳 0.01；新曲線單步差都小於 0.02
        assert.isTrue(maxStep < 0.02, `單步跳變過大：${maxStep}`);
    });

    suite.test('舊分段行為邊界值對照：100/70 不變（0%），0 不變（60%），中段改為連續曲線', () => {
        const oldTable: Array<{ vigor: number; old: number }> = [
            { vigor: 100, old: 0 },
            { vigor: 70, old: 0.01 },
            { vigor: 50, old: 0.08 },
            { vigor: 30, old: 0.15 },
            { vigor: 15, old: 0.4 },
            { vigor: 0, old: 0.6 },
        ];
        for (const row of oldTable) {
            const now = failureRateForVigor(row.vigor);
            assert.isTrue(now >= 0 && now <= 0.6, `精力 ${row.vigor} 失敗率越界：${now}`);
            // 與舊值差距皆在 0.05 以內（連續曲線的近似誤差）
            assert.isTrue(Math.abs(now - row.old) <= 0.05, `精力 ${row.vigor}：新 ${now} 舊 ${row.old}`);
        }
    });

    suite.test('精力超出範圍時失敗率夾限：負值視為 0（60%），高於 70 為 0', () => {
        assert.isTrue(Math.abs(failureRateForVigor(-20) - 0.6) < 1e-9);
        assert.equals(0, failureRateForVigor(150));
    });

    suite.test('精力充足（> 70）的訓練不擲骰，不會失敗', () => {
        const next = resolveAcademyAction(createAcademySnapshot(ADMISSION), { actionType: 'TRAIN', targetStat: 'str' });
        assert.equals(0, next.chronicles.filter((c) => c.kind === 'TRAIN_FAILED').length);
    });

    suite.test('精力耗盡時訓練會失敗：失敗零增益，但精力照扣；同一輸入結果相同', () => {
        let snap: AcademyStateSnapshot = createAcademySnapshot({ ...ADMISSION, initialEnergy: 0 });
        let failures = 0;
        for (let i = 0; i < 10; i++) {
            // 季事件是待處理打斷點，先選第一項（其加成不計入訓練本身）
            if (snap.pendingInterrupt === 'SEASON_EVENT') snap = resolveAcademyAction(snap, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: snap.interruptOptions[0] });
            const beforeTotal = academyStatTotal(snap.stats);
            const beforeFailures = snap.chronicles.filter((c) => c.kind === 'TRAIN_FAILED').length;
            snap = resolveAcademyAction(snap, { actionType: 'TRAIN', targetStat: 'str' });
            const failedNow = snap.chronicles.filter((c) => c.kind === 'TRAIN_FAILED').length > beforeFailures;
            if (failedNow) {
                failures++;
                assert.equals(beforeTotal, academyStatTotal(snap.stats));
            }
        }
        assert.isTrue(failures > 0);
        const replay = resolveAcademyAction(createAcademySnapshot({ ...ADMISSION, initialEnergy: 0 }), { actionType: 'TRAIN', targetStat: 'str' });
        assert.equals(JSON.stringify(replay), JSON.stringify(resolveAcademyAction(createAcademySnapshot({ ...ADMISSION, initialEnergy: 0 }), { actionType: 'TRAIN', targetStat: 'str' })));
    });

    suite.test('心情分段：絕好調 ×1.16、好調 ×1.10、普通 ×1.00、不調 ×0.92、絕不調 ×0.85；入學預設 60', () => {
        assert.equals(116, moodGainPct(80));
        assert.equals(110, moodGainPct(60));
        assert.equals(100, moodGainPct(30));
        assert.equals(92, moodGainPct(29));
        assert.equals(92, moodGainPct(10));
        assert.equals(85, moodGainPct(9));
        assert.equals(85, moodGainPct(0));
        assert.equals(60, createAcademySnapshot(ADMISSION).mood);
        assert.equals(100, clampMood(150));
        assert.equals(0, clampMood(-5));
    });

    suite.test('心情（五段關、舊三段）：訓練成功 +3、休息 +8；心情高的訓練收益較高（同一骰流）', () => {
        withMoodStages(false, () => {
        const base = createAcademySnapshot(ADMISSION);
        assert.equals(63, resolveAcademyAction(base, { actionType: 'TRAIN', targetStat: 'str' }).mood);
        assert.equals(68, resolveAcademyAction(base, { actionType: 'REST' }).mood);
        const high = { ...createAcademySnapshot(ADMISSION), mood: 80 };
        const low = { ...createAcademySnapshot(ADMISSION), mood: 20 };
        const gainHigh = resolveAcademyAction(high, { actionType: 'TRAIN', targetStat: 'str' }).stats.str - high.stats.str;
        const gainLow = resolveAcademyAction(low, { actionType: 'TRAIN', targetStat: 'str' }).stats.str - low.stats.str;
        assert.isTrue(gainHigh > gainLow);
        });
    });

    suite.test('心情（五段關、舊三段）第 18 回合期中達標（五維合計 ≥ 600）：各項 +5、心情 +10，寫入「期中達標」', () => {
        withMoodStages(false, () => {
        const rich = { ...createAcademySnapshot(ADMISSION), currentTurn: 17, stats: { str: 124, lea: 124, int: 124, pol: 124, cha: 124 } };
        const next = resolveAcademyAction(rich, { actionType: 'REST' });
        assert.equals('MIDTERM', next.pendingInterrupt);
        assert.equals(1, next.chronicles.filter((c) => c.kind === 'MIDTERM_MET').length);
        assert.equals(0, next.chronicles.filter((c) => c.kind === 'MIDTERM_MISSED').length);
        assert.equals(129, next.stats.str);
        assert.equals((rich.mood as number) + 8 + 10, next.mood);
        });
    });

    suite.test('心情（五段關、舊三段）第 18 回合期中未達標：精力 −20、心情 −10，沒有五維獎勵', () => {
        withMoodStages(false, () => {
        const poor = { ...createAcademySnapshot({ ...ADMISSION, initialEnergy: 50 }), currentTurn: 17, stats: { str: 10, lea: 10, int: 10, pol: 10, cha: 10 } };
        const next = resolveAcademyAction(poor, { actionType: 'REST' });
        // 休息隨機回 40～60（規格 §28），期中未達標再扣 20：50 + [40,60] − 20
        const { min: gainMin, max: gainMax } = ACADEMY_GROWTH_RULES.energy.restGain;
        assert.isTrue(next.energy >= 50 + gainMin - 20 && next.energy <= 50 + gainMax - 20, `精力 ${next.energy} 不在預期區間`);
        assert.equals(1, next.chronicles.filter((c) => c.kind === 'MIDTERM_MISSED').length);
        assert.equals(10, next.stats.str);
        assert.equals((poor.mood as number) + 8 - 10, next.mood);
        });
    });

    suite.test('心情（五段開）：訓練成功 +3、休息從好段不再掉回普通；心情高的訓練收益較高（同一骰流）', () => {
        withMoodStages(true, () => {
            const base = createAcademySnapshot(ADMISSION);
            assert.equals(63, resolveAcademyAction(base, { actionType: 'TRAIN', targetStat: 'str' }).mood, '成功 +3 不變');
            // 初始 60 在「好」段，休息維持 60（P1：好／極好不再掉回普通）
            assert.equals(recoverOnRestP1(60, 100), resolveAcademyAction(base, { actionType: 'REST' }).mood);
            assert.equals(60, resolveAcademyAction(base, { actionType: 'REST' }).mood);
            const high = { ...createAcademySnapshot(ADMISSION), mood: 80 };
            const low = { ...createAcademySnapshot(ADMISSION), mood: 20 };
            const gainHigh = resolveAcademyAction(high, { actionType: 'TRAIN', targetStat: 'str' }).stats.str - high.stats.str;
            const gainLow = resolveAcademyAction(low, { actionType: 'TRAIN', targetStat: 'str' }).stats.str - low.stats.str;
            assert.isTrue(gainHigh > gainLow);
        });
    });

    suite.test('心情（五段開）第 18 回合期中達標：休息維持好段，再 +10，寫入「期中達標」', () => {
        withMoodStages(true, () => {
            const rich = { ...createAcademySnapshot(ADMISSION), currentTurn: 17, stats: { str: 124, lea: 124, int: 124, pol: 124, cha: 124 } };
            const next = resolveAcademyAction(rich, { actionType: 'REST' });
            assert.equals('MIDTERM', next.pendingInterrupt);
            assert.equals(1, next.chronicles.filter((c) => c.kind === 'MIDTERM_MET').length);
            assert.equals(129, next.stats.str);
            assert.equals(recoverOnRestP1(rich.mood as number, 100) + ACADEMY_GROWTH_RULES.mood.midtermGoalMetDelta, next.mood);
        });
    });

    suite.test('心情（五段開）第 18 回合期中未達標：休息維持好段，再 −10，沒有五維獎勵', () => {
        withMoodStages(true, () => {
            const poor = { ...createAcademySnapshot({ ...ADMISSION, initialEnergy: 50 }), currentTurn: 17, stats: { str: 10, lea: 10, int: 10, pol: 10, cha: 10 } };
            const next = resolveAcademyAction(poor, { actionType: 'REST' });
            assert.equals(1, next.chronicles.filter((c) => c.kind === 'MIDTERM_MISSED').length);
            assert.equals(10, next.stats.str);
            assert.equals(recoverOnRestP1(poor.mood as number, 100) + ACADEMY_GROWTH_RULES.mood.midtermGoalMissDelta, next.mood);
        });
    });

    suite.test('季隨機事件：第 5 回合開始前抽一件，選項結算後寫入「學府事件」，同一件不再抽', () => {
        const at5 = resolveAcademyAction({ ...createAcademySnapshot(ADMISSION), currentTurn: 4 }, { actionType: 'REST' });
        assert.equals('SEASON_EVENT', at5.pendingInterrupt);
        assert.equals(2, at5.interruptOptions.length);
        const eventId = at5.seasonEventPending;
        assert.isTrue(typeof eventId === 'string');
        const after = resolveAcademyAction(at5, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: at5.interruptOptions[0] });
        assert.equals(null, after.pendingInterrupt);
        assert.equals(eventId, after.seasonEventDoneIds?.[0]);
        assert.equals(1, after.chronicles.filter((c) => c.kind === 'SEASON_EVENT').length);
        assert.equals(JSON.stringify(resolveAcademyAction(at5, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: at5.interruptOptions[0] })), JSON.stringify(after));
    });

    suite.test('季事件池抽空：共鳴結算後不得卡在殘留打斷點上（清掉 pendingInterrupt）', () => {
        const allDone = ACADEMY_GROWTH_RULES.seasonEvent.pool.map((e) => e.id);
        // 共鳴打斷結算後 currentTurn 已 +1；此時季事件池已全數抽過
        const waiting: AcademyStateSnapshot = {
            ...createAcademySnapshot(ADMISSION),
            currentTurn: 5,
            pendingInterrupt: 'RESONANCE',
            interruptOptions: ['WITNESS'],
            seasonEventDoneIds: allDone,
        };
        const next = resolveAcademyAction(waiting, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'WITNESS' });
        assert.equals(null, next.pendingInterrupt);
        assert.equals(0, next.interruptOptions.length);
        assert.equals(0, next.chronicles.filter((c) => c.kind === 'SEASON_EVENT').length);
        assert.equals(5, next.currentTurn);
        // 可以繼續推進，不會被擋住
        const moved = resolveAcademyAction(next, { actionType: 'REST' });
        assert.equals(6, moved.currentTurn);
    });

    suite.test('季事件回合：第 5、14、23、32 回合（每季 9 回合，季內第 5 回合）', () => {
        assert.equals(5, seasonEventDrawTurn(0));
        assert.equals(14, seasonEventDrawTurn(1));
        assert.equals(23, seasonEventDrawTurn(2));
        assert.equals(32, seasonEventDrawTurn(3));
    });

    suite.test('心情分段邊界（moodTierOf）：0 絕不調、10 不調、30 普通、60 好調、80 絕好調；小數無條件捨去，越界夾回', () => {
        assert.equals('VERY_LOW', moodTierOf(0).id);
        assert.equals('VERY_LOW', moodTierOf(9).id);
        assert.equals('LOW', moodTierOf(10).id);
        assert.equals('LOW', moodTierOf(29).id);
        assert.equals('NORMAL', moodTierOf(30).id);
        assert.equals('NORMAL', moodTierOf(59).id);
        assert.equals('GOOD', moodTierOf(60).id);
        assert.equals('GOOD', moodTierOf(79).id);
        assert.equals('EXCELLENT', moodTierOf(80).id);
        assert.equals('EXCELLENT', moodTierOf(100).id);
        assert.equals('LOW', moodTierOf(29.9).id);
        assert.equals('GOOD', moodTierOf(79.9).id);
        assert.equals('VERY_LOW', moodTierOf(-5).id);
        assert.equals('EXCELLENT', moodTierOf(150).id);
        assert.equals('GOOD', moodTierOf(undefined).id);
        assert.equals('絕好調', moodTierOf(80).label);
    });

    suite.test('季序邊界（seasonIndexOf）：每季 9 回合，1～9 為第 0 季，28～36 為第 3 季', () => {
        assert.equals(0, seasonIndexOf(1));
        assert.equals(0, seasonIndexOf(9));
        assert.equals(1, seasonIndexOf(10));
        assert.equals(1, seasonIndexOf(18));
        assert.equals(2, seasonIndexOf(19));
        assert.equals(2, seasonIndexOf(27));
        assert.equals(3, seasonIndexOf(28));
        assert.equals(3, seasonIndexOf(36));
    });

    suite.test('季事件到期（dueSeasonEventIndex）：第 5/14/23/32 回合到期；前季未抽則順延，已抽的略過', () => {
        assert.equals(null, dueSeasonEventIndex(4, undefined));
        assert.equals(0, dueSeasonEventIndex(5, undefined));
        assert.equals(0, dueSeasonEventIndex(5, []));
        assert.equals(null, dueSeasonEventIndex(5, [0]));
        assert.equals(null, dueSeasonEventIndex(13, [0]));
        assert.equals(1, dueSeasonEventIndex(14, [0]));
        // 第 0 季因共鳴等打斷未抽到：到了第 14 回合仍回傳最早到期的第 0 季
        assert.equals(0, dueSeasonEventIndex(14, []));
        assert.equals(1, dueSeasonEventIndex(23, [0]));
        assert.equals(2, dueSeasonEventIndex(23, [0, 1]));
        assert.equals(null, dueSeasonEventIndex(22, [0, 1]));
        assert.equals(3, dueSeasonEventIndex(36, [0, 1, 2]));
        assert.equals(null, dueSeasonEventIndex(36, [0, 1, 2, 3]));
    });

    suite.test('期中達標門檻（midtermGoalMet）：五維合計 599 未達、600 達標；門檻取自規則表', () => {
        assert.equals(600, ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast);
        assert.isFalse(midtermGoalMet({ str: 120, lea: 120, int: 120, pol: 120, cha: 119 }));
        assert.isTrue(midtermGoalMet({ str: 120, lea: 120, int: 120, pol: 120, cha: 120 }));
        assert.isTrue(midtermGoalMet({ str: 120, lea: 120, int: 120, pol: 120, cha: 121 }));
        assert.isFalse(midtermGoalMet({ str: 0, lea: 0, int: 0, pol: 0, cha: 0 }));
    });

    suite.test('季事件抽取（注入假 rng）：抽取器收到的權重即規則表權重，已抽過的不進權重表，結果對應同一件', () => {
        const pool = ACADEMY_GROWTH_RULES.seasonEvent.pool;
        const proto = AcademyRng.prototype as unknown as { pickWeighted: (weights: readonly number[], salt: string) => number };
        const hadOwn = Object.prototype.hasOwnProperty.call(proto, 'pickWeighted');
        const original = proto.pickWeighted;
        const seen: number[][] = [];
        // 假 rng：固定選最後一項，並記下引擎實際傳入的權重陣列
        proto.pickWeighted = function (weights: readonly number[]): number {
            seen.push([...weights]);
            return weights.length - 1;
        };
        try {
            const at5 = resolveAcademyAction({ ...createAcademySnapshot(ADMISSION), currentTurn: 4 }, { actionType: 'REST' });
            assert.lengthEquals(1, seen);
            assert.equals(JSON.stringify(pool.map((e) => e.weight)), JSON.stringify(seen[0]));
            assert.equals(pool[pool.length - 1].id, at5.seasonEventPending);
            // 第 0 件已抽過：權重表只剩其餘件，且結果仍對應表中最後一件
            const at5b = resolveAcademyAction({ ...createAcademySnapshot(ADMISSION), currentTurn: 4, seasonEventDoneIds: [pool[0].id] }, { actionType: 'REST' });
            assert.equals(2, seen.length);
            assert.equals(JSON.stringify(pool.slice(1).map((e) => e.weight)), JSON.stringify(seen[1]));
            assert.equals(pool[pool.length - 1].id, at5b.seasonEventPending);
        } finally {
            if (hadOwn) proto.pickWeighted = original;
            else delete (proto as Partial<typeof proto>).pickWeighted;
        }
    });

    suite.test('季事件權重分布：權重 4 的件抽中比例明顯高於權重 1 的件，權重 0 的件從不被抽（300 次，每次不同入學種子）', () => {
        const pool = ACADEMY_GROWTH_RULES.seasonEvent.pool;
        const originalWeights = pool.map((e) => e.weight);
        const zeroId = pool[0].id;
        const heavyId = pool[1].id;
        pool[0].weight = 0;
        pool[1].weight = 4;
        const counts: Record<string, number> = {};
        try {
            for (let i = 0; i < 300; i++) {
                const snap = resolveAcademyAction({ ...createAcademySnapshot({ ...ADMISSION, childId: `child-w-${i}` }), currentTurn: 4 }, { actionType: 'REST' });
                const id = snap.seasonEventPending ?? '';
                counts[id] = (counts[id] ?? 0) + 1;
            }
        } finally {
            pool.forEach((e, idx) => { e.weight = originalWeights[idx]; });
        }
        assert.equals(0, counts[zeroId] ?? 0, '權重 0 的季事件不應被抽中');
        const heavy = counts[heavyId] ?? 0;
        // 期望次數 = 300 × 4 /（4 + 其餘可抽件數×1）；池子擴充時依池大小計算下限，只防止權重失效
        const others = pool.length - 2;
        const expectedHeavy = (300 * 4) / (4 + others);
        assert.greaterOrEqual(Math.floor(expectedHeavy * 0.6), heavy);
        for (const e of pool) {
            if (e.id === heavyId || e.id === zeroId) continue;
            assert.isTrue(heavy > (counts[e.id] ?? 0), `${e.id} 抽中 ${counts[e.id] ?? 0} 次，不應不低於高權重件的 ${heavy} 次`);
        }
    });

    suite.test('季事件屬性上限：單項 ≤500、總量 ≤2000，超出的增量被截掉，不溢出', () => {
        const pending: AcademyStateSnapshot = {
            ...createAcademySnapshot(ADMISSION),
            currentTurn: 5,
            pendingInterrupt: 'SEASON_EVENT',
            seasonEventPending: 'SE_STUDY_CIRCLE',
            interruptOptions: ['A', 'B'],
            seasonEventsDrawn: [0],
            // 總量 1999：int 只剩 1 點空間；lea 已達單項上限 500
            stats: { str: 500, lea: 500, int: 499, pol: 300, cha: 200 },
        };
        // 選項 A：int +4、lea +2、mood +2
        const after = resolveAcademyAction(pending, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'A' });
        assert.equals(500, after.stats.int);
        assert.equals(500, after.stats.lea);
        assert.equals(500, after.stats.str);
        for (const key of ACADEMY_STAT_KEYS) assert.isTrue(after.stats[key] <= ACADEMY_STAT_CAP, `${key} 超過單項上限`);
        assert.isTrue(academyStatTotal(after.stats) <= ACADEMY_STAT_TOTAL_CAP, '五維總量超過上限');
    });

    suite.test('季事件心情上下限：結算後心情夾在 0～100，不溢出也不為負', () => {
        const settle = (mood: number, eventId: string, optionId: string): AcademyStateSnapshot => {
            const pending: AcademyStateSnapshot = {
                ...createAcademySnapshot(ADMISSION),
                currentTurn: 5,
                pendingInterrupt: 'SEASON_EVENT',
                seasonEventPending: eventId,
                interruptOptions: ['A', 'B'],
                seasonEventsDrawn: [0],
                mood,
            };
            return resolveAcademyAction(pending, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: optionId });
        };
        // 上限：99 + 2 → 100；100 + 8 → 仍為 100（SE_STUDY_CIRCLE 選項 B，moodDelta +8）
        assert.equals(100, settle(99, 'SE_STUDY_CIRCLE', 'A').mood);
        assert.equals(100, settle(100, 'SE_STUDY_CIRCLE', 'B').mood);
        // 下限：3 − 6 → 0；0 − 6 → 仍為 0（SE_LAMP_NIGHT 選項 A，moodDelta −6）
        assert.equals(0, settle(3, 'SE_LAMP_NIGHT', 'A').mood);
        assert.equals(0, settle(0, 'SE_LAMP_NIGHT', 'A').mood);
        // 一般範圍不被夾動：61 − 6 → 55
        assert.equals(55, settle(61, 'SE_LAMP_NIGHT', 'A').mood);
    });

    suite.test('舊存檔沒有季事件欄位：讀取與繼續訓練不報錯，事件狀態為預設值，且照常在第 5 回合抽事件', () => {
        const store = new MemoryStore();
        new AcademyAntiSLManager(store).begin(createAcademySnapshot(ADMISSION));
        // 模擬舊版存檔：移除季事件三個欄位後落盤
        const record = JSON.parse(store.data ?? 'null') as AcademySaveRecord;
        delete record.committed.seasonEventsDrawn;
        delete record.committed.seasonEventPending;
        delete record.committed.seasonEventDoneIds;
        store.data = JSON.stringify(record);

        const mgr = new AcademyAntiSLManager(store);
        const recovered = mgr.recover();
        assert.isTrue(recovered !== null, '舊存檔應可讀取');
        let state = recovered!.snapshot;
        // 讀取後：沒有已抽紀錄、沒有待處理事件、沒有已完成事件
        assert.equals(0, (state.seasonEventsDrawn ?? []).length);
        assert.isTrue((state.seasonEventPending ?? null) === null);
        assert.equals(0, (state.seasonEventDoneIds ?? []).length);
        // 繼續訓練直到第 5 回合抽到季事件，不拋錯
        // 每步 commit 後照既有流程 acknowledge，否則下一步會因未確認被拒
        for (let guard = 0; guard < 20 && !(state.seasonEventsDrawn ?? []).includes(0); guard++) {
            state = mgr.commit(nextAction(state));
            state = mgr.acknowledge();
        }
        assert.isTrue((state.seasonEventsDrawn ?? []).includes(0), '第 0 季事件應在第 5 回合抽到');
        assert.equals('SEASON_EVENT', state.pendingInterrupt);
        // 結算後照常推進，事件寫入已完成與學府事件紀錄
        state = mgr.commit({ actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] });
        state = mgr.acknowledge();
        assert.equals(1, (state.seasonEventDoneIds ?? []).length);
        assert.equals(1, state.chronicles.filter((c) => c.kind === 'SEASON_EVENT').length);
        const turnBefore = state.currentTurn;
        state = mgr.commit({ actionType: 'TRAIN', targetStat: 'int' });
        assert.isTrue(state.currentTurn > turnBefore, '繼續訓練後應推進回合');
    });

    suite.test('五段心情開啟：學年挑戰關閉（旗標預設）：固定輸入的全程結果釘住（三組種子、36 回合；PROG-2-12570 失敗率改連續後重新釘值；五段 P1（升 5／降 20）＋整體係數 1.12 後再次重新釘值）', () => {
        const golden: GoldenPin = {
            'world-alpha': { stats: { str: 67, lea: 136, int: 125, pol: 92, cha: 102 }, turn: 36, energy: 67, chronicles: 36 },
            'world-beta': { stats: { str: 80, lea: 115, int: 100, pol: 85, cha: 82 }, turn: 36, energy: 62, chronicles: 31 },
            'world-gamma': { stats: { str: 91, lea: 104, int: 115, pol: 88, cha: 71 }, turn: 36, energy: 23, chronicles: 35 },
        };
        const prevMood = ACADEMY_MOOD_STAGES.enabled;
        // 黃金值是「無適性」的舊數值：測試內注入適性旗標關閉，finally 還原；黃金值不改
        const aptRules = aptitudeJsonForGolden as { enabled?: boolean };
        const prevApt = aptRules.enabled;
        aptRules.enabled = false;
        ACADEMY_MOOD_STAGES.enabled = true;
        try { checkGoldenPins(golden, 2499, '課程卡預覽收益總和（五段整體係數 1.12 後重新釘值，PROG-2-12602 P1）'); } finally { ACADEMY_MOOD_STAGES.enabled = prevMood; aptRules.enabled = prevApt; }
    });

    suite.test('五段心情與趣聞皆關閉（等於 v13 0fbc71560b）：全程結果與預覽總和回到 v13 釘值', () => {
        // 期望值取自 git show 0fbc71560b:tests/AcademyTrainingEngine.test.ts，旗標關閉時必須逐位相同
        const golden: GoldenPin = {
            'world-alpha': { stats: { str: 63, lea: 132, int: 128, pol: 93, cha: 98 }, turn: 36, energy: 18, chronicles: 29 },
            'world-beta': { stats: { str: 99, lea: 135, int: 116, pol: 89, cha: 84 }, turn: 36, energy: 16, chronicles: 19 },
            // world-gamma 原本抽到釀酒事件；年齡不明改抽別件（1228-b 年齡閘），所以這一列不再是 v13 原值
            'world-gamma': { stats: { str: 79, lea: 129, int: 124, pol: 102, cha: 66 }, turn: 36, energy: 19, chronicles: 22 },
        };
        const prevMood = ACADEMY_MOOD_STAGES.enabled;
        // 黃金值是「無適性」的舊數值：測試內注入適性旗標關閉，finally 還原；黃金值不改
        const aptRules = aptitudeJsonForGolden as { enabled?: boolean };
        const prevApt = aptRules.enabled;
        aptRules.enabled = false;
        const anecdote = ACADEMY_EXAM_ANECDOTE_DATA as unknown as { enabled?: boolean };
        const prevAnecdote = anecdote.enabled;
        ACADEMY_MOOD_STAGES.enabled = false;
        anecdote.enabled = false;
        try { checkGoldenPins(golden, 2233, '課程卡預覽收益總和與 v13 相同'); } finally { ACADEMY_MOOD_STAGES.enabled = prevMood; aptRules.enabled = prevApt; anecdote.enabled = prevAnecdote; }
    });

    suite.test('學年挑戰開啟：只改本次訓練的課程收益，預覽與結算一致，屬性仍受上限約束', () => {
        const rules = SEASON_CHALLENGE_RULES as { enabled: boolean };
        const cfg = CHALLENGE_AFFIX_CONFIG as { enabled: boolean };
        const prev = { rules: rules.enabled, cfg: cfg.enabled };
        rules.enabled = true;
        cfg.enabled = true;
        try {
            let turn = -1;
            let stat: AcademyStatKey = 'str';
            for (let t = 19; t < 40 && turn < 0; t++) {
                const hit = ACADEMY_STAT_KEYS.find((k) => challengeTrainGainPct(t, k) !== 0);
                if (hit) { turn = t; stat = hit; }
            }
            assert.isTrue(turn >= 19, '第二學年起應有帶課程成長的挑戰季');
            const pct = challengeTrainGainPct(turn, stat);
            const start = { ...createAcademySnapshot({ ...ADMISSION, controlMode: AcademyControlMode.MANUAL }), currentTurn: turn, energy: 80 };
            const before = start.stats[stat];
            const onGain = previewAcademyTrain(start, stat, 0).gain;
            rules.enabled = false;
            cfg.enabled = false;
            const offGain = previewAcademyTrain(start, stat, 0).gain;
            rules.enabled = true;
            cfg.enabled = true;
            if (pct > 0) assert.isTrue(onGain >= offGain, '加成為正時收益不減');
            else assert.isTrue(onGain <= offGain, '加成為負時收益不增');
            assert.isTrue(onGain !== offGain, '非零加成要真的改變收益');
            assert.isTrue(onGain <= ACADEMY_STAT_CAP - start.stats[stat], '不超過單項上限');
            const after = resolveAcademyAction(start, { actionType: 'TRAIN', targetStat: stat });
            assert.equals(onGain, after.stats[stat] - start.stats[stat], '結算與預覽一致（精力充足、無失敗）');
            assert.equals(before, start.stats[stat], '預覽不改既有屬性值');
        } finally {
            rules.enabled = prev.rules;
            cfg.enabled = prev.cfg;
        }
    });

    suite.test('學年挑戰×適性封頂：加成被截掉才標 challengeCapped；旗標關或未截斷不帶欄位', () => {
        const rules = SEASON_CHALLENGE_RULES as { enabled: boolean };
        const cfg = CHALLENGE_AFFIX_CONFIG as { enabled: boolean };
        const apt = require('../assets/resources/data/academy-aptitude.json') as { enabled: boolean; maxTotalPct: number };
        const prev = { rules: rules.enabled, cfg: cfg.enabled, apt: apt.enabled, cap: apt.maxTotalPct };
        try {
            rules.enabled = true;
            cfg.enabled = true;
            let turn = -1;
            let stat: AcademyStatKey = 'str';
            for (let t = 19; t < 40 && turn < 0; t++) {
                const hit = ACADEMY_STAT_KEYS.find((k) => challengeTrainGainPct(t, k) > 0);
                if (hit) { turn = t; stat = hit; }
            }
            assert.isTrue(turn >= 19, '需要一個帶正向課程成長的挑戰季');
            const base = { ...createAcademySnapshot({ ...ADMISSION, controlMode: AcademyControlMode.MANUAL }), currentTurn: turn, energy: 80 };
            const train = { actionType: 'TRAIN' as const, targetStat: stat };
            const capped = (s: unknown): unknown => (s as { lastTrainFx?: { challengeCapped?: unknown } }).lastTrainFx?.challengeCapped;

            // (a) 旗標關閉：結果與無挑戰時相同，fx 不帶新欄位
            rules.enabled = false;
            cfg.enabled = false;
            apt.enabled = false;
            const off = resolveAcademyAction(base, train);
            assert.isTrue(!('challengeCapped' in (off.lastTrainFx ?? {})), '旗標關閉時不帶 challengeCapped 欄位');
            rules.enabled = true;
            cfg.enabled = true;

            // (b) 適性封頂（上限 110%）截掉挑戰加成：S 級 125% 已超過上限，標 aptitude
            apt.enabled = true;
            apt.maxTotalPct = 110;
            const aptitude = { str: 'B', int: 'B', lea: 'B', pol: 'B', cha: 'B', [stat]: 'S' } as unknown as AcademyStateSnapshot['aptitude'];
            const snapB = { ...base, aptitude, aptitudeEnabled: true };
            const afterB = resolveAcademyAction(snapB, train);
            assert.equals('aptitude', capped(afterB), '挑戰加成被適性封頂截掉要標記');
            assert.equals(afterB.stats[stat] - snapB.stats[stat], afterB.lastTrainFx?.gain, '結算收益仍與 fx 一致');

            // (c) 未截斷：全 B（倍率 100%）、上限 160%，挑戰加成在封頂內，不標記
            apt.maxTotalPct = prev.cap;
            const snapC = { ...base, aptitude: { str: 'B', int: 'B', lea: 'B', pol: 'B', cha: 'B' } as unknown as AcademyStateSnapshot['aptitude'], aptitudeEnabled: true };
            const afterC = resolveAcademyAction(snapC, train);
            assert.isTrue(!('challengeCapped' in (afterC.lastTrainFx ?? {})), '未截斷時不帶 challengeCapped 欄位');

            // (d) 屬性上限截掉：單項已到上限，加成無法入帳，標 stat
            apt.enabled = false;
            const snapD = { ...base, stats: { ...base.stats, [stat]: ACADEMY_STAT_CAP } };
            const afterD = resolveAcademyAction(snapD, train);
            assert.equals('stat', capped(afterD), '屬性上限截掉挑戰加成要標記 stat');
        } finally {
            rules.enabled = prev.rules;
            cfg.enabled = prev.cfg;
            apt.enabled = prev.apt;
            apt.maxTotalPct = prev.cap;
        }
    });

    return suite;
}
