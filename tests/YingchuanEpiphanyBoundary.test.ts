/**
 * YingchuanEpiphanyBoundary.test.ts — 七日清談頓悟屬性加成邊界（PROG-2-12031，接續 PROG-2-11958 / #4154）。
 *
 * 涵蓋：屬性已到單項上限 500、加成區間 14～21、同種子重跑結果一致。
 * 測試 helper 寫法與 YingchuanAcademy.test.ts 相同。
 */
import { assert, TestSuite } from './TestRunner';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyActionPayload, AcademyControlMode, AcademyId, AcademyStateSnapshot, AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    EssayCard,
    EssayCardCategory,
    YINGCHUAN_GIMMICK,
    YINGCHUAN_MENTOR_CATALOG,
    assignYingchuanMentors,
    yingchuanEpiphanyBoostRange,
    yingchuanStateOf,
} from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

const G = YINGCHUAN_GIMMICK;
const ADMISSION = {
    worldSeed: 'world-yc-edge',
    clanUuid: 'clan-xun',
    childId: 'child-xun-yu',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 60,
    initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 },
};

const earthCard = (id: string): EssayCard => ({ id, name: id, category: EssayCardCategory.EARTH, star: 1, debatePower: 10 });

/** 推進一步；若有每季事件打斷點就先選第一項 */
function act(state: AcademyStateSnapshot, action: AcademyActionPayload): AcademyStateSnapshot {
    let before = state;
    while (before.pendingInterrupt === 'SEASON_EVENT') {
        before = resolveAcademyAction(before, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: before.interruptOptions[0] }, G);
    }
    let next = resolveAcademyAction(before, action, G);
    while (yingchuanStateOf(next).eventPending && !next.pendingInterrupt) {
        next = resolveAcademyAction(next, { actionType: 'GIMMICK_INTERACT', selectedOptionId: 'EVENT:A' }, G);
    }
    return next;
}

interface EpiphanyRun {
    boost: number;
    before: number;
    after: number;
    statKey: string;
    chronicleJson: string;
}

/**
 * 郭嘉（天系→智力）入學、走到第 6 回合、好感拉滿，再打一場清談觸發頓悟。
 * presetStats 可在清談前先把屬性墊高（測上限用）。
 */
function runEpiphany(childId: string, presetStats?: Partial<Record<AcademyStatKey, number>>): EpiphanyRun {
    const guoJia = YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === 'guo-jia')!;
    let state = createAcademySnapshot({ ...ADMISSION, childId, controlMode: AcademyControlMode.MANUAL }, G);
    state = assignYingchuanMentors(state, [guoJia]);
    while (state.currentTurn < 6) state = act(state, { actionType: 'REST' });
    if (presetStats) Object.assign(state.stats, presetStats);
    yingchuanStateOf(state).mentors[0].bond = 100;
    yingchuanStateOf(state).handCards = [earthCard('a'), earthCard('b'), earthCard('c')];
    const before = state.stats.int;
    state = resolveAcademyAction(state, { actionType: 'GIMMICK_INTERACT', selectedOptionId: 'DEBATE:0,1,2' }, G);
    const epiphany = state.chronicles.filter((c) => c.kind === 'YC_EPIPHANY');
    assert.equals(1, epiphany.length, `${childId} 應該剛好觸發一次頓悟`);
    return {
        boost: epiphany[0].descArgs![3] as number,
        before,
        after: state.stats.int,
        statKey: epiphany[0].descArgs![2] as string,
        chronicleJson: JSON.stringify(state.chronicles),
    };
}

export function createYingchuanEpiphanyBoundarySuite(): TestSuite {
    const suite = new TestSuite('YingchuanAcademy 頓悟加成邊界 (PROG-2-12031)');

    suite.test('屬性已到上限 500：頓悟照觸發、加成為 0、屬性停在 500，仍寫入靈感與編年紀錄', () => {
        const r = runEpiphany('kid-cap-500', { int: 500 });
        assert.equals('int', r.statKey);
        assert.equals(500, r.before);
        assert.equals(0, r.boost);
        assert.equals(500, r.after);
        assert.isTrue(r.chronicleJson.indexOf('YC_EPIPHANY') >= 0);
    });

    suite.test('屬性只差 1 點到上限：加成截在 1，屬性不超過 500', () => {
        const r = runEpiphany('kid-cap-499', { int: 499 });
        assert.equals(499, r.before);
        assert.equals(1, r.boost);
        assert.equals(500, r.after);
    });

    suite.test('加成區間：設定為 14～21，多位孩子的實際加成都落在區間內', () => {
        const range = yingchuanEpiphanyBoostRange();
        assert.equals(14, range.min);
        assert.equals(21, range.max);
        const seen = new Set<number>();
        for (let i = 0; i < 30; i++) {
            const r = runEpiphany(`kid-range-${i}`);
            assert.isTrue(r.boost >= 14 && r.boost <= 21, `kid-range-${i} 加成 ${r.boost} 超出 14～21`);
            assert.equals(r.before + r.boost, r.after, `kid-range-${i} 屬性變化與加成不符`);
            seen.add(r.boost);
        }
        assert.isTrue(seen.size > 1, '30 位孩子的加成全部相同，亂數可能沒有生效');
    });

    suite.test('同一種子重跑：加成、屬性變化、編年紀錄完全一致', () => {
        const a = runEpiphany('kid-replay');
        const b = runEpiphany('kid-replay');
        assert.equals(a.boost, b.boost);
        assert.equals(a.after, b.after);
        assert.equals(a.chronicleJson, b.chronicleJson);
    });

    return suite;
}
