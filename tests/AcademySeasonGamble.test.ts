/**
 * AcademySeasonGamble — 季事件賭注選項（seasonbet，PROG-2-12069）
 * 賭注選項帶 gamble 欄位：成功套選項本身數值，失敗套 gamble.failure；同種子同回合結果固定。
 *
 * Unity 對照：EditMode Test 跑純狀態機，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ADMISSION = {
    worldSeed: 'world-alpha',
    clanUuid: 'clan-001',
    childId: 'child-gamble',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
};

const pool = ACADEMY_GROWTH_RULES.seasonEvent.pool;
const gambleOptions = pool.flatMap((e) => e.options.filter((o) => o.gamble).map((o) => ({ event: e.id, option: o })));

function settle(childId: string, eventId: string, optionId: string): AcademyStateSnapshot {
    const pending: AcademyStateSnapshot = {
        ...createAcademySnapshot({ ...ADMISSION, childId }),
        currentTurn: 5,
        pendingInterrupt: 'SEASON_EVENT',
        seasonEventPending: eventId,
        interruptOptions: ['A', 'B'],
        seasonEventsDrawn: [0],
        mood: 50,
    };
    return resolveAcademyAction(pending, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: optionId });
}

export function createAcademySeasonGambleSuite(): TestSuite {
    const suite = new TestSuite('AcademySeasonGamble (季事件賭注選項 seasonbet)');

    suite.test('賭注選項資料合法：機率 1～99、失敗結果心情為負、一則事件最多一個賭注選項', () => {
        assert.isTrue(gambleOptions.length >= 12, `賭注選項應有 12 個以上，實際 ${gambleOptions.length}`);
        for (const { event, option } of gambleOptions) {
            const g = option.gamble!;
            assert.isTrue(Number.isInteger(g.successPercent) && g.successPercent >= 1 && g.successPercent <= 99, `${event} 機率不合法`);
            assert.isTrue(g.failure.moodDelta < 0, `${event} 失敗結果心情應為負`);
        }
        for (const e of pool) assert.isTrue(e.options.filter((o) => o.gamble).length <= 1, `${e.id} 賭注選項超過一個`);
    });

    suite.test('新增季事件 12 則（SE_GAMBLE_*），標題與選項文字都沒有「AI」「系統」', () => {
        const added = pool.filter((e) => e.id.startsWith('SE_GAMBLE_'));
        assert.equals(12, added.length);
        for (const e of pool) {
            for (const t of [e.title, ...e.options.map((o) => o.label)]) {
                assert.isTrue(!/AI/.test(t) && !t.includes('系統'), `${e.id} 含禁用字樣：${t}`);
            }
        }
    });

    suite.test('賭注結算：多種子下成功與失敗都會出現，且各自套對應數值；同種子結果可重現', () => {
        const target = gambleOptions.find((g) => g.event === 'SE_GAMBLE_NIGHT_WALL')!;
        const g = target.option.gamble!;
        const optId = target.option.id;
        let win = 0;
        let lose = 0;
        for (let i = 0; i < 200; i++) {
            const r = settle(`child-g-${i}`, target.event, optId);
            const again = settle(`child-g-${i}`, target.event, optId);
            assert.equals(JSON.stringify(r), JSON.stringify(again), '同種子結果不可重現');
            if (r.mood === 50 + target.option.moodDelta) {
                win++;
                assert.equals(Math.min(100, 35 + (target.option.statDelta.cha ?? 0)), r.stats.cha, '成功應加屬性');
            } else {
                lose++;
                assert.equals(50 + g.failure.moodDelta, r.mood, '失敗應套失敗心情');
                assert.equals(35, r.stats.cha, '失敗不加屬性');
            }
        }
        assert.isTrue(win > 0 && lose > 0, `成功 ${win} 失敗 ${lose}，兩種都該出現`);
        const rate = win / 200;
        assert.isTrue(rate > g.successPercent / 100 - 0.15 && rate < g.successPercent / 100 + 0.15, `成功率 ${rate} 偏離 ${g.successPercent}%`);
    });

    suite.test('沒有賭注的選項照舊：固定套 statDelta／moodDelta', () => {
        const r = settle('child-plain', 'SE_STUDY_CIRCLE', 'B');
        assert.equals(58, r.mood);
    });

    return suite;
}
