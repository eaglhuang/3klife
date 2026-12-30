/**
 * AcademySummerCampView.test.ts — 夏訓選擇畫面資料模型單元測試：四方針卡、主修加成、精力門檻與不可選原因、
 * 進度、完成後的結果摘要、不改傳入的狀態。
 */
import { assert, TestSuite } from './TestRunner';
import { startSummerCamp, recordSummerCampTurn } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { buildAcademySummerCampViewModel } from '../assets/scripts/core/systems/nurture/AcademySummerCampView';

export function createAcademySummerCampViewSuite(): TestSuite {
    const suite = new TestSuite('AcademySummerCampView');

    suite.test('四張方針卡依固定順序輸出：文院、武館、遊學、均衡', () => {
        const vm = buildAcademySummerCampViewModel({ energy: 100 });
        assert.equals(4, vm.policies.length);
        assert.equals('WEN', vm.policies[0].id);
        assert.equals('WU', vm.policies[1].id);
        assert.equals('YOUXUE', vm.policies[2].id);
        assert.equals('BALANCED', vm.policies[3].id);
        assert.equals('ui.academy.summercampview.policy.WEN.name', vm.policies[0].nameKey);
    });

    suite.test('文院主修智、政 150，其餘 80；主修列依五維順序', () => {
        const wen = buildAcademySummerCampViewModel({ energy: 100 }).policies[0];
        assert.equals(80, wen.otherPct);
        assert.equals(2, wen.focus.length);
        assert.equals('int', wen.focus[0].stat);
        assert.equals(150, wen.focus[0].pct);
        assert.equals('pol', wen.focus[1].stat);
        assert.equals(150, wen.focus[1].pct);
        assert.equals('ui.academy.summercampview.stat.int', wen.focus[0].statLabelKey);
    });

    suite.test('遊學附帶 1 次出遊事件，其餘為 0；均衡五維皆列為主修 120', () => {
        const vm = buildAcademySummerCampViewModel({ energy: 100 });
        assert.equals(1, vm.policies[2].outingEvents);
        assert.equals(0, vm.policies[0].outingEvents);
        assert.equals(5, vm.policies[3].focus.length);
        for (const row of vm.policies[3].focus) assert.equals(120, row.pct);
        assert.equals(120, vm.policies[3].otherPct);
    });

    suite.test('精力門檻：82 可選，81 四張卡都不可選並附所需精力', () => {
        const ok = buildAcademySummerCampViewModel({ energy: 82 });
        assert.equals(82, ok.requiredEnergy);
        assert.isTrue(ok.policies.every((p) => p.enabled && p.blockReason === null));

        const low = buildAcademySummerCampViewModel({ energy: 81 });
        assert.equals(81, low.energy);
        assert.isTrue(low.policies.every((p) => !p.enabled));
        const reason = low.policies[0].blockReason;
        assert.equals('ui.academy.summercampview.reason.energy', reason?.key ?? '');
        assert.equals(82, reason?.params.required ?? -1);
    });

    suite.test('非有限精力視為 0，不可選', () => {
        const vm = buildAcademySummerCampViewModel({ energy: Number.NaN });
        assert.equals(0, vm.energy);
        assert.isFalse(vm.policies[0].enabled);
    });

    suite.test('選取方針只標記該卡 selected，不影響可選性', () => {
        const vm = buildAcademySummerCampViewModel({ energy: 100, selectedPolicy: 'WU' });
        assert.isFalse(vm.policies[0].selected);
        assert.isTrue(vm.policies[1].selected);
        assert.isTrue(vm.policies[1].enabled);
    });

    suite.test('未開始：進度為 0／4 回合，狀態為未開始，無結果', () => {
        const vm = buildAcademySummerCampViewModel({ energy: 100, state: null });
        assert.equals(0, vm.progress.currentTurn);
        assert.equals(4, vm.progress.turnsTotal);
        assert.equals(0, vm.progress.turnsDone);
        assert.equals(4, vm.progress.turnsLeft);
        assert.equals(0, vm.progress.percent);
        assert.equals('ui.academy.summercampview.status.notStarted', vm.progress.statusKey);
        assert.isTrue(vm.result === null);
    });

    suite.test('進行中：第 2 回合開始時顯示第 2／4，已完成 1 回合為 25%，其餘方針不可選', () => {
        const state = recordSummerCampTurn(startSummerCamp('WEN'));
        const vm = buildAcademySummerCampViewModel({ energy: 100, state });
        assert.equals(2, vm.progress.currentTurn);
        assert.equals(1, vm.progress.turnsDone);
        assert.equals(3, vm.progress.turnsLeft);
        assert.equals(25, vm.progress.percent);
        assert.equals('ui.academy.summercampview.status.inProgress', vm.progress.statusKey);
        assert.isTrue(vm.policies.every((p) => !p.enabled));
        assert.equals('ui.academy.summercampview.reason.inProgress', vm.policies[0].blockReason?.key ?? '');
        assert.isTrue(vm.result === null);
    });

    suite.test('完成：顯示 4／4、100%、結果摘要含方針與剩餘出遊事件，不可再選', () => {
        let state = startSummerCamp('YOUXUE');
        for (let i = 0; i < 4; i++) state = recordSummerCampTurn(state);
        const vm = buildAcademySummerCampViewModel({ energy: 500, state });
        assert.equals(4, vm.progress.currentTurn);
        assert.equals(100, vm.progress.percent);
        assert.equals('ui.academy.summercampview.status.done', vm.progress.statusKey);
        assert.isTrue(vm.policies.every((p) => !p.enabled));
        assert.equals('ui.academy.summercampview.reason.finished', vm.policies[0].blockReason?.key ?? '');
        assert.isTrue(vm.result !== null);
        assert.equals('YOUXUE', vm.result?.policyId ?? '');
        assert.equals('ui.academy.summercampview.policy.YOUXUE.name', vm.result?.policyNameKey ?? '');
        assert.equals(4, vm.result?.turnsDone ?? -1);
        assert.equals(1, vm.result?.outingEventsLeft ?? -1);
    });

    suite.test('傳入的狀態物件不被修改', () => {
        const state = recordSummerCampTurn(startSummerCamp('BALANCED'));
        const before = JSON.stringify(state);
        buildAcademySummerCampViewModel({ energy: 10, state, selectedPolicy: 'WEN' });
        assert.equals(before, JSON.stringify(state));
    });

    return suite;
}
