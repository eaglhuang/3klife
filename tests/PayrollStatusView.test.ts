/**
 * PayrollStatusView — 府庫總覽與欠薪徽章純函式測試（PROG-2-10838）
 *
 * 驗證：府庫未建立回 null、下季預估薪水／糧草／稅入與季末結算同式、府庫不足幾季標紅、
 * 欠薪徽章的顯示門檻與快離職判定、JSON 參數解析的明確失敗。
 * 測試不經 run-cli.ts 註冊（由 X02 統一註冊）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    arrearsBadgeView,
    buildArrearsBadgeViews,
    buildTreasurySummary,
    parsePayrollStatusUiParams,
    rosterArrearsBadgeView,
    type PayrollStatusUiParams,
    treasuryBarVisible,
} from '../assets/scripts/core/economy/PayrollStatusView';
import type { SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { salaryOfRank } from '../assets/scripts/core/systems/GeneralSalary';

const CONFIG: SeasonPayrollConfig = {
    unpaidLoyaltyPenalty: 2,
    reliefGiftLoyalty: 3,
    grainPerRank: 4,
    commerceTaxPercent: 110,
    startingSeasons: 4,
    departLoyaltyThreshold: 20,
    departChancePercent: 30,
};
const PARAMS: PayrollStatusUiParams = { lowTreasurySeasons: 2, badgeMinArrears: 1 };

export function createPayrollStatusViewSuite(): TestSuite {
    const suite = new TestSuite('PayrollStatusView (府庫與欠薪狀態 PROG-2-10838)');

    suite.test('府庫尚未建立（null）時不產生總覽', () => {
        const view = buildTreasurySummary({ treasuryGold: null, payees: [{ rank: 3 }], config: CONFIG, params: PARAMS });
        assert.equals(null, view);
    });

    suite.test('下季預估：薪水、糧草、稅入與結算同式，府庫可支付季數', () => {
        const payees = [{ rank: 3 }, { rank: 1 }];
        const gold = salaryOfRank(3) + salaryOfRank(1);
        const view = buildTreasurySummary({ treasuryGold: 1000, payees, config: CONFIG, params: PARAMS });
        assert.equals(true, view !== null);
        if (!view) return;
        assert.equals(gold, view.seasonGold);
        assert.equals(4 * 3 + 4 * 1, view.seasonGrain);
        assert.equals(Math.floor((gold * 110) / 100), view.taxGold);
        assert.equals(2, view.headcount);
        assert.equals(Math.floor(1000 / gold), view.seasonsCovered);
        assert.equals(false, view.lowTreasury);
    });

    suite.test('府庫不足 lowTreasurySeasons 季薪水時標紅', () => {
        const payees = [{ rank: 3 }];
        const gold = salaryOfRank(3);
        const view = buildTreasurySummary({ treasuryGold: gold, payees, config: CONFIG, params: PARAMS });
        assert.equals(true, view !== null);
        if (!view) return;
        assert.equals(1, view.seasonsCovered);
        assert.equals(true, view.lowTreasury);
    });

    suite.test('沒有應領薪武將時季數為無限、不標紅', () => {
        const view = buildTreasurySummary({ treasuryGold: 0, payees: [], config: CONFIG, params: PARAMS });
        assert.equals(true, view !== null);
        if (!view) return;
        assert.equals(0, view.seasonGold);
        assert.equals(false, view.lowTreasury);
    });

    suite.test('欠薪徽章：沒欠薪不顯示；欠薪但未達快離職為 owed', () => {
        const none = arrearsBadgeView({ arrears: 0, warned: false, loyalty: 10 }, CONFIG, PARAMS);
        assert.equals(false, none.visible);
        const owed = arrearsBadgeView({ arrears: 1, warned: false, loyalty: 50 }, CONFIG, PARAMS);
        assert.equals(true, owed.visible);
        assert.equals('owed', owed.tone);
        assert.equals(1, owed.arrears);
    });

    suite.test('欠薪徽章：已警告或忠誠 ≤ 門檻且仍欠薪為快離職 danger', () => {
        const warned = arrearsBadgeView({ arrears: 2, warned: true, loyalty: 40 }, CONFIG, PARAMS);
        assert.equals('danger', warned.tone);
        const lowLoyalty = arrearsBadgeView({ arrears: 1, warned: false, loyalty: 20 }, CONFIG, PARAMS);
        assert.equals('danger', lowLoyalty.tone);
    });

    suite.test('欠薪門檻 badgeMinArrears 生效', () => {
        const strict: PayrollStatusUiParams = { lowTreasurySeasons: 2, badgeMinArrears: 3 };
        const hidden = arrearsBadgeView({ arrears: 2, warned: false, loyalty: 50 }, CONFIG, strict);
        assert.equals(false, hidden.visible);
    });

    suite.test('快離職即使未達欠薪門檻也顯示紅字', () => {
        const strict: PayrollStatusUiParams = { lowTreasurySeasons: 2, badgeMinArrears: 3 };
        const danger = arrearsBadgeView({ arrears: 1, warned: true, loyalty: 50 }, CONFIG, strict);
        assert.equals(true, danger.visible);
        assert.equals('danger', danger.tone);
    });

    suite.test('名冊徽章 map：只收需要顯示的武將，沒事的不進 map', () => {
        const payees = [
            { id: 'a', arrears: 0, warned: false, loyalty: 50 },
            { id: 'b', arrears: 2, warned: false, loyalty: 50 },
            { id: 'c', arrears: 1, warned: true, loyalty: 40 },
        ];
        const map = buildArrearsBadgeViews(payees, CONFIG, PARAMS);
        assert.equals(false, map.has('a'));
        assert.equals('owed', map.get('b')?.tone ?? '');
        assert.equals('danger', map.get('c')?.tone ?? '');
        assert.equals(2, map.size);
    });

    suite.test('參數 JSON：缺欄位或非法值明確回 null', () => {
        assert.equals(null, parsePayrollStatusUiParams({ lowTreasurySeasons: 2 }));
        assert.equals(null, parsePayrollStatusUiParams({ lowTreasurySeasons: -1, badgeMinArrears: 1 }));
        assert.equals(null, parsePayrollStatusUiParams({ lowTreasurySeasons: 2, badgeMinArrears: 0 }));
        assert.equals(null, parsePayrollStatusUiParams(null));
        const ok = parsePayrollStatusUiParams({ provisional: true, lowTreasurySeasons: 2, badgeMinArrears: 1 });
        assert.equals(2, ok?.lowTreasurySeasons);
    });

    suite.test('名冊欠薪徽章：沒人欠薪不顯示；有欠薪取欠最多季數', () => {
        const none = rosterArrearsBadgeView([{ arrears: 0, warned: false, loyalty: 50 }], CONFIG, PARAMS);
        assert.equals(false, none.visible);
        assert.equals(false, rosterArrearsBadgeView([], CONFIG, PARAMS).visible);
        const roster = [
            { arrears: 1, warned: false, loyalty: 60 },
            { arrears: 3, warned: false, loyalty: 60 },
            { arrears: 2, warned: false, loyalty: 60 },
        ];
        const view = rosterArrearsBadgeView(roster, CONFIG, PARAMS);
        assert.equals(true, view.visible);
        assert.equals('owed', view.tone);
        assert.equals(3, view.arrears);
    });

    suite.test('名冊欠薪徽章：快離職者優先於欠薪季數較多者', () => {
        const roster = [
            { arrears: 5, warned: false, loyalty: 60 },
            { arrears: 1, warned: true, loyalty: 60 },
        ];
        const view = rosterArrearsBadgeView(roster, CONFIG, PARAMS);
        assert.equals('danger', view.tone);
        assert.equals(1, view.arrears);
    });

    suite.test('名冊欠薪徽章：未達 badgeMinArrears 門檻的武將不計入', () => {
        const strict: PayrollStatusUiParams = { lowTreasurySeasons: 2, badgeMinArrears: 3 };
        const view = rosterArrearsBadgeView([{ arrears: 2, warned: false, loyalty: 50 }], CONFIG, strict);
        assert.equals(false, view.visible);
    });

    suite.test('參數 JSON：displayMode 未填預設 worst；非法值回 null', () => {
        const dflt = parsePayrollStatusUiParams({ lowTreasurySeasons: 2, badgeMinArrears: 1 });
        assert.equals('worst', dflt?.displayMode);
        const summary = parsePayrollStatusUiParams({ lowTreasurySeasons: 2, badgeMinArrears: 1, displayMode: 'summary' });
        assert.equals('summary', summary?.displayMode);
        assert.equals(null, parsePayrollStatusUiParams({ lowTreasurySeasons: 2, badgeMinArrears: 1, displayMode: 'bogus' }));
    });

    const SUMMARY: PayrollStatusUiParams = { lowTreasurySeasons: 2, badgeMinArrears: 1, displayMode: 'summary' };

    suite.test('彙總模式：0 人欠薪不顯示', () => {
        const view = rosterArrearsBadgeView([{ arrears: 0, warned: false, loyalty: 50 }], CONFIG, SUMMARY);
        assert.equals(false, view.visible);
        assert.equals(0, view.headcount);
    });

    suite.test('彙總模式：1 人欠薪，人數 1、最久季數為該人', () => {
        const view = rosterArrearsBadgeView([{ arrears: 2, warned: false, loyalty: 60 }], CONFIG, SUMMARY);
        assert.equals(true, view.visible);
        assert.equals(1, view.headcount);
        assert.equals(2, view.arrears);
        assert.equals('owed', view.tone);
    });

    suite.test('彙總模式：多人欠薪，人數為達門檻人數、季數取最久，且有人快離職即 danger', () => {
        const roster = [
            { arrears: 1, warned: false, loyalty: 60 },
            { arrears: 3, warned: false, loyalty: 60 },
            { arrears: 0, warned: false, loyalty: 60 },
            { arrears: 2, warned: true, loyalty: 60 },
        ];
        const view = rosterArrearsBadgeView(roster, CONFIG, SUMMARY);
        assert.equals(true, view.visible);
        assert.equals(3, view.headcount);
        assert.equals(3, view.arrears);
        assert.equals('danger', view.tone);
    });

    suite.test('彙總模式：未達 badgeMinArrears 門檻的不計入人數', () => {
        const strict: PayrollStatusUiParams = { lowTreasurySeasons: 2, badgeMinArrears: 3, displayMode: 'summary' };
        const roster = [
            { arrears: 2, warned: false, loyalty: 60 },
            { arrears: 4, warned: false, loyalty: 60 },
        ];
        const view = rosterArrearsBadgeView(roster, CONFIG, strict);
        assert.equals(1, view.headcount);
        assert.equals(4, view.arrears);
    });

    suite.test('worst 模式（預設）不帶 headcount，行為維持原樣', () => {
        const roster = [{ arrears: 3, warned: false, loyalty: 60 }];
        const view = rosterArrearsBadgeView(roster, CONFIG, { ...PARAMS, displayMode: 'worst' });
        assert.equals(undefined, view.headcount);
        assert.equals(3, view.arrears);
    });

    suite.test('府庫還沒蓋、也沒有上季報告：府庫條不顯示；有明細就顯示', () => {
        assert.isFalse(treasuryBarVisible(null, []));
        assert.isTrue(treasuryBarVisible(null, ['上季發薪']));
    });

    return suite;
}
