/**
 * AcademySummerCampEngine — 夏訓接引擎整合測試（PROG-2-11574 campengine）：
 * 窗口內開始、連續 4 回合套用加成、不跨弱冠、快照記錄、重入不重複、舊存檔補成「未開始」。
 * 數值與窗口全部讀 academy-summer-camp.json 與 AcademyTypes 常數，不寫死回合數。
 */
import { assert, TestSuite } from './TestRunner';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import {
    applySummerCampGain,
    summerCampRules,
    summerCampStartTurn,
} from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import {
    createAcademySnapshot,
    previewAcademyTrain,
    resolveAcademyAction,
    startAcademySummerCamp,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import {
    ACADEMY_COMING_OF_AGE_TURN,
    AcademyControlMode,
    AcademyId,
    type AcademyStateSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

const FIRST = summerCampStartTurn();
const LAST = ACADEMY_COMING_OF_AGE_TURN - summerCampRules().turns;

function makeAt(turn: number, extra: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: 'world-camp',
        clanUuid: 'clan-camp',
        childId: `camp-${turn}`,
        academyId: AcademyId.YINGCHUAN,
        admissionTurn: 48,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
    return { ...base, controlMode: AcademyControlMode.AUTO, currentTurn: turn, energy: 100, ...extra };
}

function rest(s: AcademyStateSnapshot): AcademyStateSnapshot {
    return resolveAcademyAction(s, { actionType: 'REST' });
}

function throws(fn: () => unknown): boolean {
    try { fn(); } catch { return true; }
    return false;
}

export function createAcademySummerCampEngineSuite(): TestSuite {
    const suite = new TestSuite('AcademySummerCampEngine');

    suite.test('窗口邊界：第 19 回合～第 23 回合可開始，之後與之前都不行', () => {
        assert.equals(19, FIRST, 'JSON 起點 19');
        assert.equals(23, LAST, '最後可開始回合 23（27 − 4）');
        for (let t = FIRST; t <= LAST; t++) assert.isTrue(!throws(() => startAcademySummerCamp(makeAt(t), 'WU')), `第 ${t} 回合可開始`);
        for (const t of [FIRST - 1, LAST + 1, ACADEMY_COMING_OF_AGE_TURN, ACADEMY_COMING_OF_AGE_TURN + 1]) {
            assert.isTrue(throws(() => startAcademySummerCamp(makeAt(t), 'WU')), `第 ${t} 回合不能開始`);
        }
    });

    suite.test('第 19 回合開始：快照記錄方針，連續 4 回合套用加成，第 5 回合恢復', () => {
        const rules = summerCampRules();
        const plain = makeAt(FIRST);
        let s = startAcademySummerCamp(plain, 'WU');
        assert.equals('WU', s.summerCamp!.policy, '快照記錄方針');
        assert.equals(0, s.summerCamp!.turnsDone, '尚未修習');
        assert.isTrue(plain.summerCamp === undefined || plain.summerCamp === null, '不改動傳入快照');
        const plainGain = previewAcademyTrain(plain, 'str', 0).gain;
        assert.equals(applySummerCampGain(plainGain, 'WU', 'str'), previewAcademyTrain(s, 'str', 0).gain, '開始後收益乘方針倍率');
        for (let i = 1; i <= rules.turns; i++) {
            s = rest(s);
            assert.equals(i, s.summerCamp!.turnsDone, `第 ${i} 回合記入`);
        }
        assert.equals(FIRST + rules.turns, s.currentTurn, '剛好四回合');
        assert.equals(previewAcademyTrain({ ...s, summerCamp: null }, 'str', 0).gain, previewAcademyTrain(s, 'str', 0).gain, '練完不再套用');
        assert.isTrue(throws(() => startAcademySummerCamp(makeAt(FIRST, { summerCamp: s.summerCamp }), 'WU')), '練完不能再開');
    });

    suite.test('第 23 回合開始：四回合練完不跨過弱冠回合', () => {
        let s = startAcademySummerCamp(makeAt(LAST), 'WEN');
        for (let i = 0; i < summerCampRules().turns; i++) s = rest(s);
        assert.equals(ACADEMY_COMING_OF_AGE_TURN, s.currentTurn, '練完正好到弱冠回合');
        assert.equals(summerCampRules().turns, s.summerCamp!.turnsDone, '四回合全完成');
    });

    suite.test('第 24 回合不能開始（會跨過弱冠）；精力不足也不能開始', () => {
        assert.isTrue(throws(() => startAcademySummerCamp(makeAt(LAST + 1), 'WU')), '第 24 回合拒絕');
        assert.isTrue(throws(() => startAcademySummerCamp(makeAt(FIRST, { energy: 0 }), 'WU')), '精力不足拒絕');
        assert.isTrue(throws(() => startAcademySummerCamp(makeAt(FIRST, { graduated: true }), 'WU')), '已結業拒絕');
    });

    suite.test('重入：夏訓中再開始被拒；存檔往返後進度不變、加成不重複套用', () => {
        let s = startAcademySummerCamp(makeAt(FIRST), 'BALANCED');
        s = rest(rest(s));
        assert.isTrue(throws(() => startAcademySummerCamp(s, 'WU')), '進行中不能重開');
        const reloaded = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(s)) as AcademyStateSnapshot);
        assert.equals(2, reloaded.summerCamp!.turnsDone, '重入進度保留');
        assert.equals('BALANCED', reloaded.summerCamp!.policy, '方針保留');
        assert.isTrue(throws(() => startAcademySummerCamp(reloaded, 'WU')), '重入後仍不能重開');
        assert.equals(previewAcademyTrain(s, 'int', 0).gain, previewAcademyTrain(reloaded, 'int', 0).gain, '收益與重入前相同（不疊加）');
        const done = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(rest(rest(reloaded)))) as AcademyStateSnapshot);
        assert.equals(summerCampRules().turns, done.summerCamp!.turnsDone, '練滿存檔重入仍是滿');
    });

    suite.test('舊存檔沒有夏訓狀態：補成「未開始」，可正常開始', () => {
        const legacy = JSON.parse(JSON.stringify(makeAt(FIRST))) as Record<string, unknown>;
        delete legacy.summerCamp;
        const fixed = normalizeAcademySnapshotP2(legacy as unknown as AcademyStateSnapshot);
        assert.isTrue(fixed.summerCamp === null, '缺值補成 null（未開始）');
        const bad = normalizeAcademySnapshotP2({ ...legacy, summerCamp: { policy: 'NOPE', turnsDone: 2 } } as unknown as AcademyStateSnapshot);
        assert.isTrue(bad.summerCamp === null, '壞值也補成未開始');
        assert.equals('WU', startAcademySummerCamp(fixed, 'WU').summerCamp!.policy, '補值後可開始');
    });

    suite.test('夏訓期間外出照 JSON：遊學外出事件次數用掉一次，一般方針不變', () => {
        const youxue = startAcademySummerCamp(makeAt(FIRST), 'YOUXUE');
        assert.equals(summerCampRules().policies.YOUXUE.outingEvents, youxue.summerCamp!.outingEventsLeft, '開始時帶入 JSON 次數');
        const out = resolveAcademyAction(youxue, { actionType: 'OUTING' });
        assert.equals(youxue.summerCamp!.outingEventsLeft - 1, out.summerCamp!.outingEventsLeft, '外出用掉一次');
        assert.equals(1, out.summerCamp!.turnsDone, '外出回合照常計入夏訓回合');
        const wu = resolveAcademyAction(startAcademySummerCamp(makeAt(FIRST), 'WU'), { actionType: 'OUTING' });
        assert.equals(0, wu.summerCamp!.outingEventsLeft, '武館本無外出事件');
    });

    return suite;
}
