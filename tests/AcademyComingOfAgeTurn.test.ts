/**
 * AcademyComingOfAgeTurn — 弱冠禮回合整局驗證（coa27，12/10 使用者裁定：弱冠第 27 回合）。
 *
 * 從入學跑到第 36 回合（結業），驗證：
 *   - 弱冠只在第 27 回合觸發一次；
 *   - 每一步都做存檔 JSON 來回後（模擬重新載入），仍只觸發一次、事件序列與不重載時完全相同；
 *   - 不和第 18 回合期中、第 18／36 回合祈禱（學年末）、第 19～22 回合夏訓撞期；
 *   - 弱冠回合來自 academy-growth-rules.json midtermGoal.comingOfAgeTurn：把 JSON 改成 25 後，弱冠真的移到 25 回合。
 *
 * 純邏輯，不依賴 cc。Unity 對照：EditMode 測試裡跑一整局狀態機並做不變量檢查。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    createAcademySnapshot,
    resolveAcademyAction,
    schoolEventDrawTurn,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { summerCampRules, summerCampStartTurn } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import {
    ACADEMY_COMING_OF_AGE_TURN,
    ACADEMY_MIDTERM_TURN,
    ACADEMY_STAT_KEYS,
    ACADEMY_TOTAL_TURNS,
    AcademyControlMode,
    AcademyId,
    type AcademyInterruptKind,
    type AcademyStateSnapshot,
    type AcademyStatKey,
    isAcademyYearEnd,
    scheduledInterruptAt,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

const MENTOR_IDS: readonly string[] = ['xun-yu', 'guo-jia', 'chen-qun'];
const MAX_STEPS = 600;
const START_STATS: Record<AcademyStatKey, number> = { str: 50, lea: 50, int: 50, pol: 50, cha: 50 };

interface InterruptEvent {
    turn: number;
    kind: AcademyInterruptKind;
}

interface ScheduleRun {
    events: InterruptEvent[];
    graduated: boolean;
    finalTurn: number;
}

function enroll(seed: string): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan-coa27', childId: 'child-coa27', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { ...START_STATS }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = MENTOR_IDS.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: 40 }));
    return assignYingchuanMentors(base, defs);
}

/** 存檔來回：JSON 序列化再還原，等同玩家關掉遊戲再讀回來 */
function saveAndReload(s: AcademyStateSnapshot): AcademyStateSnapshot {
    return JSON.parse(JSON.stringify(s)) as AcademyStateSnapshot;
}

/**
 * 跑一局。每次看到打斷點就記下「當時的回合＋種類」；同一個打斷點若重複出現會留下兩筆，
 * 所以「只觸發一次」就是事件表裡同種類只有一筆。reloadEachStep=true 時每一步都存檔來回。
 */
function runSchedule(seed: string, reloadEachStep: boolean): ScheduleRun {
    let s = enroll(seed);
    const events: InterruptEvent[] = [];
    let steps = 0;
    for (; steps < MAX_STEPS && !s.graduated; steps++) {
        if (reloadEachStep) s = saveAndReload(s);
        if (s.pendingInterrupt) {
            events.push({ turn: s.currentTurn, kind: s.pendingInterrupt });
            const option = s.interruptOptions[0];
            s = resolveAcademyAction(s, option === undefined
                ? { actionType: 'RESOLVE_INTERRUPT' }
                : { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
            continue;
        }
        const action = s.energy < 30
            ? { actionType: 'REST' as const }
            : { actionType: 'TRAIN' as const, targetStat: ACADEMY_STAT_KEYS[s.currentTurn % ACADEMY_STAT_KEYS.length] };
        s = resolveAcademyAction(s, action, YINGCHUAN_GIMMICK);
    }
    assert.isTrue(steps < MAX_STEPS, `單局步數超過上限 ${MAX_STEPS}，疑似卡住`);
    return { events, graduated: s.graduated, finalTurn: s.currentTurn };
}

function eventsOfKind(run: ScheduleRun, kind: AcademyInterruptKind): InterruptEvent[] {
    return run.events.filter((e) => e.kind === kind);
}

export function createAcademyComingOfAgeTurnSuite(): TestSuite {
    const suite = new TestSuite('AcademyComingOfAgeTurn (弱冠第 27 回合整局)');
    const SEEDS = ['coa27-01', 'coa27-02'];

    suite.test('常數與 JSON 一致：弱冠第 27 回合，只在這一回合打斷', () => {
        assert.equals(27, ACADEMY_COMING_OF_AGE_TURN);
        assert.equals(ACADEMY_COMING_OF_AGE_TURN, ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn);
        assert.equals('COMING_OF_AGE', scheduledInterruptAt(27, ACADEMY_MIDTERM_TURN, ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn));
        assert.equals(null, scheduledInterruptAt(26));
        assert.equals(null, scheduledInterruptAt(28));
    });

    for (const seed of SEEDS) {
        suite.test(`整局不重載：${seed} 弱冠只在第 27 回合觸發一次，並跑到第 36 回合結業`, () => {
            const run = runSchedule(seed, false);
            const coming = eventsOfKind(run, 'COMING_OF_AGE');
            assert.equals(1, coming.length, '弱冠應只觸發一次');
            assert.equals(27, coming[0].turn, '弱冠應在第 27 回合');
            assert.isTrue(run.graduated, '應跑到結業');
            assert.equals(ACADEMY_TOTAL_TURNS, run.finalTurn);
        });

        suite.test(`存檔來回：${seed} 每一步都存檔再讀回，弱冠仍只一次，事件序列與不重載相同`, () => {
            const plain = runSchedule(seed, false);
            const reloaded = runSchedule(seed, true);
            const coming = eventsOfKind(reloaded, 'COMING_OF_AGE');
            assert.equals(1, coming.length, '讀檔後弱冠不可重複觸發');
            assert.equals(27, coming[0].turn);
            assert.equals(JSON.stringify(plain.events), JSON.stringify(reloaded.events), '存檔來回不應改變打斷序列');
            assert.isTrue(reloaded.graduated);
        });
    }

    suite.test('不撞期：第 27 回合只有弱冠；第 18 回合只有期中；夏訓與學年末不會在 27 回合', () => {
        const run = runSchedule(SEEDS[0], false);
        const at27 = run.events.filter((e) => e.turn === 27);
        assert.equals(1, at27.length, '第 27 回合只能有一個打斷點');
        assert.equals('COMING_OF_AGE', at27[0].kind);
        const at18 = run.events.filter((e) => e.turn === ACADEMY_MIDTERM_TURN);
        assert.equals(1, at18.length, '第 18 回合只能有一個打斷點');
        assert.equals('MIDTERM', at18[0].kind);
        assert.equals(1, eventsOfKind(run, 'MIDTERM').length, '期中全程只考一次');

        assert.isTrue(isAcademyYearEnd(18) && isAcademyYearEnd(36), '祈禱在學年末（18、36）');
        assert.equals(false, isAcademyYearEnd(27), '第 27 回合不是學年末，不和祈禱撞');

        const campStart = summerCampStartTurn();
        const campEnd = campStart + summerCampRules().turns - 1;
        assert.equals(19, campStart);
        assert.equals(22, campEnd);
        assert.isTrue(27 < campStart || 27 > campEnd, '第 27 回合不在夏訓 19～22 內');
        for (const e of run.events) {
            if (e.turn >= campStart && e.turn <= campEnd) assert.isTrue(e.kind !== 'COMING_OF_AGE', `夏訓回合 ${e.turn} 不應出現弱冠`);
        }

        for (let i = 0; i < 4; i++) {
            assert.isTrue(schoolEventDrawTurn(i) !== 27, `校內事件季槽 ${i} 不可落在第 27 回合`);
        }
        const seasonEvents = run.events.filter((e) => e.kind === 'SEASON_EVENT');
        assert.isTrue(seasonEvents.every((e) => e.turn !== 27), '季事件不可落在第 27 回合');
    });

    suite.test('JSON 驅動：把 comingOfAgeTurn 改成 25，弱冠就移到第 25 回合（不寫死 27）', () => {
        const rules = ACADEMY_GROWTH_RULES.midtermGoal as { comingOfAgeTurn: number };
        const original = rules.comingOfAgeTurn;
        try {
            rules.comingOfAgeTurn = 25;
            const run = runSchedule(SEEDS[0], true);
            const coming = eventsOfKind(run, 'COMING_OF_AGE');
            assert.equals(1, coming.length, 'JSON 改 25 後弱冠仍只一次');
            assert.equals(25, coming[0].turn, '弱冠應跟著 JSON 走到第 25 回合');
        } finally {
            rules.comingOfAgeTurn = original;
        }
        assert.equals(27, ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn, '測試結束後 JSON 值應還原');
    });

    return suite;
}
