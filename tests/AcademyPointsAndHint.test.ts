/**
 * AcademyPointsAndHint — G06 學識點賺取／存檔／顯示欄位、G07 師承提示。
 *
 * Unity 對照：EditMode Test 直接跑純 C# 狀態機。
 */
import { assert, TestSuite } from './TestRunner';
import { readSnapshotKnowledgeLedger, toSkillPointLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { createAcademySnapshot, resolveAcademyAction, type AcademyAdmission } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_SKILL_POINT_CONFIG } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import { academySessionPointsFields, academySettlePointsFields } from '../assets/scripts/core/systems/nurture/AcademyPointsViewModel';
import { normalizeAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    AcademyId,
    type AcademyActionPayload,
    type AcademyInterruptKind,
    type AcademyStateSnapshot,
    type AcademyStatKey,
    type IAcademyGimmickHandler,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

const CANDIDATES = ['TACA_01', 'TACA_03'];

const ADMISSION: AcademyAdmission = {
    worldSeed: 'world-points',
    clanUuid: 'clan-points',
    childId: 'child-points',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    hintTacticIds: CANDIDATES,
};

const FALLBACK_TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

const train = (stat: AcademyStatKey): AcademyActionPayload => ({ actionType: 'TRAIN', targetStat: stat });
const balanceOf = (s: AcademyStateSnapshot): number => toSkillPointLedger(readSnapshotKnowledgeLedger(s)).balance;
const hintTotal = (s: AcademyStateSnapshot): number => Object.values(s.academyHintCounts ?? {}).reduce((a, b) => a + b, 0);
const admit = (patch: Partial<AcademyAdmission> = {}): AcademyStateSnapshot => createAcademySnapshot({ ...ADMISSION, ...patch });
/** 帶一位教官入學（潁川不足額時另有駐院名師補位） */
const admitTaught = (patch: Partial<AcademyAdmission> = {}): AcademyStateSnapshot => ({
    ...admit(patch),
    gimmickStatePayload: { mentors: [{ generalId: 'mentor-test', name: '測試教官', bond: 0, specialty: 'int', rarity: 'R' }] },
});

/** 學府機制倍率固定爆擊：每次成功訓練都是重大共鳴 */
const BURST: IAcademyGimmickHandler = {
    academyId: AcademyId.YINGCHUAN,
    initGimmickState: () => ({}),
    onTurnStart: () => undefined,
    onTrain: () => ({ statBonusPct: 200, extraEnergyCost: 0, gimmickLogs: [] }),
    onTurnEnd: () => undefined,
};

function pendingAt(kind: AcademyInterruptKind, options: string[], patch: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    return { ...admit(), pendingInterrupt: kind, interruptOptions: options, ...patch };
}

function pointsFromResolve(state: AcademyStateSnapshot, option: string): number {
    return balanceOf(resolveAcademyAction(state, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option })) - balanceOf(state);
}

/** 依序做完 plan（打斷點一律選第一個候選），直到結業 */
function runToGraduation(start: AcademyStateSnapshot, plan: readonly AcademyActionPayload[]): AcademyStateSnapshot {
    let state = start;
    let i = 0;
    for (let guard = 0; guard < 200 && !state.graduated; guard++) {
        state = state.pendingInterrupt
            ? resolveAcademyAction(state, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] })
            : resolveAcademyAction(state, plan[i++]);
    }
    return state;
}

/** 預算表的組合：智力 7 回合、非智力 15 回合、休息 14 回合（穿插休息，與是否失敗無關） */
function budgetPlan(): AcademyActionPayload[] {
    const trains = [...Array.from({ length: 7 }, () => train('int')), ...Array.from({ length: 15 }, () => train('str'))];
    return Array.from({ length: 36 }, (_, i) => (i < trains.length ? trains[i] : { actionType: 'REST' as const }));
}

/** 掃多個子嗣種子，回傳第一回合訓練後符合條件的 [前, 後] */
function firstTrainWhere(
    match: (after: AcademyStateSnapshot) => boolean, patch: Partial<AcademyStateSnapshot> = {}, gimmick?: IAcademyGimmickHandler,
): [AcademyStateSnapshot, AcademyStateSnapshot] {
    for (let n = 0; n < 400; n++) {
        const before = { ...admitTaught({ childId: `seed-${n}` }), ...patch };
        const after = resolveAcademyAction(before, train('int'), gimmick);
        if (match(after)) return [before, after];
    }
    throw new Error('找不到符合條件的種子');
}

export function createAcademyPointsAndHintSuite(): TestSuite {
    const suite = new TestSuite('AcademyPointsAndHint');

    suite.test('新入學：帳本 20 點、提示候選固定進快照、提示次數為空', () => {
        const s = admit();
        assert.equals(20, balanceOf(s), '起始餘額');
        assert.equals(20, toSkillPointLedger(readSnapshotKnowledgeLedger(s)).earned, '起始累計');
        assert.equals(CANDIDATES.join(), (s.academyHintCandidates ?? []).join(), '候選');
        assert.equals(0, hintTotal(s), '尚無提示');
    });

    suite.test('訓練給點：智 2、其餘各 1；休息不給', () => {
        const cases: [AcademyStatKey, number][] = [['str', 1], ['int', 2], ['lea', 1], ['pol', 1], ['cha', 1]];
        for (const [stat, points] of cases) {
            const s = admit();
            assert.equals(points, balanceOf(resolveAcademyAction(s, train(stat))) - balanceOf(s), stat);
        }
        assert.equals(20, balanceOf(resolveAcademyAction(admit(), { actionType: 'REST' })), '休息');
    });

    suite.test('失敗的訓練仍給學識點，但不給師承提示', () => {
        const [before, after] = firstTrainWhere((a) => a.lastTrainFx?.failed === true, { energy: 0 });
        assert.equals(2, balanceOf(after) - balanceOf(before), '失敗仍給點');
        assert.equals(0, hintTotal(after), '失敗不給提示');
    });

    suite.test('打斷點給點：期中 8、弱冠兩條路各 8、季事件 3、結業 30，共鳴不給；不能重複結算', () => {
        const cfg = ACADEMY_SKILL_POINT_CONFIG;
        assert.equals(cfg.midtermPoints, pointsFromResolve(pendingAt('MIDTERM', ['STRENGTH']), 'STRENGTH'), '期中');
        assert.equals(cfg.comingOfAgePoints, pointsFromResolve(pendingAt('COMING_OF_AGE', ['TAC_X']), 'TAC_X'), '弱冠戰法');
        const legacy = pendingAt('COMING_OF_AGE', ['TRAIT_X'], { legacySupport: { statBonusPct: {}, traitSeeds: ['TRAIT_X'] } });
        assert.equals(cfg.comingOfAgePoints, pointsFromResolve(legacy, 'TRAIT_X'), '弱冠門風');
        const event = ACADEMY_GROWTH_RULES.seasonEvent.pool[0];
        for (const option of event.options) {
            const s = pendingAt('SEASON_EVENT', event.options.map((o) => o.id), { seasonEventPending: event.id });
            assert.equals(cfg.seasonEventPoints, pointsFromResolve(s, option.id), `季事件 ${option.id}`);
        }
        assert.equals(cfg.graduationBonus, pointsFromResolve(pendingAt('GRADUATION', ['CONFIRM']), 'CONFIRM'), '結業');
        assert.equals(0, pointsFromResolve(pendingAt('RESONANCE', ['WITNESS']), 'WITNESS'), '共鳴不給點');
        const once = resolveAcademyAction(pendingAt('MIDTERM', ['STRENGTH']), { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'STRENGTH' });
        let threw = false;
        try { resolveAcademyAction(once, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'STRENGTH' }); } catch { threw = true; }
        assert.isTrue(threw, '沒有打斷點時不能再結算一次');
    });

    suite.test('舊快照缺帳本：不補起始點數，之後賺的照常累加', () => {
        const old = admit();
        delete old.academyPoints;
        delete old.knowledgeLedger;
        delete old.academyPointsMigrated;
        delete old.academyHintCandidates;
        delete old.academyHintCounts;
        const after = resolveAcademyAction(old, train('int'), BURST);
        assert.equals(2, balanceOf(after), '只有本回合的 2 點');
        assert.equals(0, hintTotal(after), '沒有候選就沒有提示');
    });

    suite.test('完整修業：預算表組合累計 107 點', () => {
        const done = runToGraduation(admit(), budgetPlan());
        assert.isTrue(done.graduated, '已結業');
        assert.equals(4, (done.seasonEventDoneIds ?? []).length, '四件季事件');
        assert.equals(107, toSkillPointLedger(readSnapshotKnowledgeLedger(done)).earned, '累計學識點');
        assert.equals(0, toSkillPointLedger(readSnapshotKnowledgeLedger(done)).spent, '只賺不花');
    });

    suite.test('學識點與提示不動引擎骰流：有無候選的整段修業數值逐一相同', () => {
        const withHints = runToGraduation(admitTaught(), budgetPlan());
        const without = runToGraduation(admitTaught({ hintTacticIds: [] }), budgetPlan());
        assert.isTrue(hintTotal(withHints) > 0, '整段修業有拿到提示');
        // 12/15 起期中達標／結業的提示來源是本屆已學戰法（不需候選），故沒有候選時只允許里程碑後的提示
        const trainingHintsBeforeMidterm = without.chronicles.filter((c) => c.kind === 'MASTER_HINT' && c.turn < 18);
        assert.equals(0, trainingHintsBeforeMidterm.length, '沒有候選：期中前不給訓練提示');
        assert.equals(without.prngSeedHex, withHints.prngSeedHex, '種子鏈');
        assert.equals(without.stepIndex, withHints.stepIndex, '步數');
        assert.equals(JSON.stringify(without.stats), JSON.stringify(withHints.stats), '五維');
        assert.equals(without.energy, withHints.energy, '精力');
    });

    suite.test('教官現身：約三成給一次提示，寫入紀事，同一快照結果固定', () => {
        let present = 0;
        let hinted = 0;
        for (let n = 0; n < 600; n++) {
            const after = resolveAcademyAction(admitTaught({ childId: `rate-${n}` }), train('int'));
            const fx = after.lastTrainFx!;
            if (fx.failed || fx.resonance) continue;
            if (fx.mentorIds.length === 0) {
                assert.equals(0, hintTotal(after), '沒有教官就沒有提示');
                continue;
            }
            present++;
            if (hintTotal(after) === 1) hinted++;
        }
        assert.isTrue(present > 50, `有教官的樣本 ${present}`);
        const rate = hinted / present;
        assert.isTrue(rate > 0.2 && rate < 0.4, `提示比例 ${rate}`);
        const [before, after] = firstTrainWhere((a) => hintTotal(a) === 1 && !a.lastTrainFx!.resonance);
        assert.equals(1, after.chronicles.filter((c) => c.kind === 'MASTER_HINT').length, '紀事');
        assert.equals(JSON.stringify(after), JSON.stringify(resolveAcademyAction(before, train('int'))), '重跑相同');
    });

    suite.test('重大共鳴必給提示；與教官現身同回合也只給一次', () => {
        for (let n = 0; n < 40; n++) {
            const after = resolveAcademyAction(admit({ childId: `burst-${n}` }), train('int'), BURST);
            assert.isTrue(after.lastTrainFx!.resonance, '共鳴');
            assert.equals(1, hintTotal(after), '恰好一次');
        }
    });

    suite.test('候選為空或全部已學會：不加次數、不寫紀事', () => {
        for (const state of [admit({ hintTacticIds: [] }), { ...admit(), learnedTactics: [...CANDIDATES] }]) {
            const after = resolveAcademyAction(state, train('int'), BURST);
            assert.equals(0, hintTotal(after), '次數');
            assert.equals(0, after.chronicles.filter((c) => c.kind === 'MASTER_HINT').length, '紀事');
        }
    });

    suite.test('存檔：候選去重去空字串、次數只留非負整數；型別錯誤丟欄位、缺欄不補', () => {
        const read = (patch: Record<string, unknown>): Record<string, unknown> => {
            const committed = { ...JSON.parse(JSON.stringify(admit())), ...patch };
            return normalizeAcademyRecord({ committed, before: null, action: null, acknowledged: true }, FALLBACK_TIME)!
                .committed as unknown as Record<string, unknown>;
        };
        const cleaned = read({ academyHintCandidates: ['B', 'A', 'B', '', ' ', 7], academyHintCounts: { A: 2, B: -1, C: 1.5, D: 'x', E: 0 } });
        assert.equals('B,A', (cleaned.academyHintCandidates as string[]).join(), '候選');
        assert.equals(JSON.stringify({ A: 2, E: 0 }), JSON.stringify(cleaned.academyHintCounts), '次數');
        const broken = read({ academyHintCandidates: 'B', academyHintCounts: [1] });
        assert.isTrue(!('academyHintCandidates' in broken) && !('academyHintCounts' in broken), '壞型別丟欄位');
        const missing = read({ academyHintCandidates: undefined, academyHintCounts: undefined, academyPoints: undefined, knowledgeLedger: undefined, academyPointsMigrated: undefined });
        assert.isTrue(missing.academyHintCandidates === undefined && missing.academyHintCounts === undefined, '缺欄不補');
        assert.equals(0, toSkillPointLedger(readSnapshotKnowledgeLedger(missing)).balance, '舊檔 0 點');
    });

    suite.test('顯示欄位：餘額、提示級數與折扣、結算前後差額與本步新提示', () => {
        const prev = { ...admit(), academyHintCounts: { TACA_03: 1 } };
        const next = { ...prev, knowledgeLedger: { balance: 22, earned: 22, spent: 0, entries: [] }, academyHintCounts: { TACA_03: 1, TACA_01: 7 } };
        const session = academySessionPointsFields(next);
        assert.equals(22, session.pointsBalance, '餘額');
        assert.equals('TACA_01:5:50,TACA_03:1:10', session.hints.map((h) => `${h.tacticId}:${h.level}:${h.discountPct}`).join(), '提示列');
        const settle = academySettlePointsFields(prev, next);
        assert.equals(20, settle.pointsBefore, '前');
        assert.equals(22, settle.pointsAfter, '後');
        assert.equals('TACA_01', settle.hintsGained.map((h) => h.tacticId).join(), '本步新提示');
        const empty = academySessionPointsFields({});
        assert.equals(0, empty.pointsBalance, '舊快照 0 點');
        assert.equals(0, empty.hints.length, '舊快照沒有提示');
    });

    return suite;
}
