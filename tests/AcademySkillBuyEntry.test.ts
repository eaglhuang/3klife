/**
 * AcademySkillBuyEntry.test.ts — 「用剩餘學識點學戰法」入口檢視模型（PROG-2-11375，skillbuyentry）
 */
import { TestSuite, assert } from './TestRunner';
import { buildSkillBuyEntry, SKILLBUY_LIST_LIMIT } from '../assets/scripts/ui/core/AcademySkillBuyEntry';
import type { AcademyTacticTierTable } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { ACADEMY_SKILL_POINT_CONFIG, cumulativeLearnPrice, createLedger } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import type { SeasonEndHostState } from '../assets/scripts/core/systems/nurture/AcademyGraduateLedger';

const TABLE: AcademyTacticTierTable = {
    schemaVersion: 1,
    tiers: { 't-small-auto': 'small', 't-medium-a': 'medium', 't-medium-b': 'medium', 't-large': 'large', 't-medium-c': 'medium', 't-medium-d': 'medium', 't-s': 'medium' },
    secretTacticIds: ['t-s'],
};

function stateOf(extra: Partial<SeasonEndHostState> = {}): SeasonEndHostState {
    return {
        ledger: createLedger(10000),
        purchasesThisSeason: 0,
        spentThisSeason: 0,
        hintCounts: {},
        poolIds: ['t-small-auto', 't-medium-a', 't-large', 't-s'],
        learnedIds: [],
        ...extra,
    };
}

export function createAcademySkillBuyEntrySuite(): TestSuite {
    const suite = new TestSuite('AcademySkillBuyEntry');

    suite.test('非季末／結業：入口不顯示', () => {
        const vm = buildSkillBuyEntry({ seasonEnd: false, state: stateOf(), tierTable: TABLE });
        assert.isFalse(vm.visible, '非季末不顯示');
        assert.equals('not-season-end', vm.reason);
        assert.equals(0, vm.rows.length, '不顯示時不列清單');
    });

    suite.test('沒有可買戰法（全部已學會或只剩奧義與免費自動學）：不顯示', () => {
        const allLearned = buildSkillBuyEntry({
            seasonEnd: true,
            state: stateOf({ learnedIds: ['t-medium-a', 't-large'] }),
            tierTable: TABLE,
        });
        assert.isFalse(allLearned.visible, '全部已學會不顯示');
        assert.equals('no-purchasable', allLearned.reason);

        const onlySecretAndAuto = buildSkillBuyEntry({
            seasonEnd: true,
            state: stateOf({ poolIds: ['t-small-auto', 't-s'] }),
            tierTable: TABLE,
        });
        assert.isFalse(onlySecretAndAuto.visible, '奧義與免費自動學不算可買');
    });

    suite.test('季末且買得起：顯示入口、剩餘點數、可按', () => {
        const vm = buildSkillBuyEntry({ seasonEnd: true, state: stateOf(), tierTable: TABLE });
        assert.isTrue(vm.visible, '季末有可買戰法應顯示');
        assert.equals('shown', vm.reason);
        assert.isTrue(vm.enabled, '買得起時可按');
        assert.equals(null, vm.notEnoughText, '買得起時不顯示不足提示');
        assert.equals('ui.academy.skillbuy.entry', vm.entryText.key);
        assert.equals('ui.academy.skillbuy.balance', vm.balanceText.key);
        assert.equals(10000, vm.balanceText.args[0] as number, '剩餘點數');
        assert.equals(ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap, vm.seasonRemainingText.args[0] as number, '未花費時本季剩餘為單季上限');
    });

    suite.test('清單排除奧義與免費自動學，名稱鍵走 hint_tactic', () => {
        const vm = buildSkillBuyEntry({ seasonEnd: true, state: stateOf(), tierTable: TABLE });
        const ids = vm.rows.map((r) => r.id);
        assert.isFalse(ids.includes('t-s'), '奧義不進清單');
        assert.isFalse(ids.includes('t-small-auto'), '免費自動學的 tier1 不進可買清單');
        assert.equals(2, ids.length, '只剩 medium 與 large 兩種');
        assert.equals('ui.academy.hint_tactic.t-medium-a', vm.rows[0].nameKey);
    });

    suite.test('買得起的排前面，價格與累計計價一致', () => {
        // 點數只夠買 medium，買不起 large
        const mediumPrice = cumulativeLearnPrice('medium', 1, 0);
        const largePrice = cumulativeLearnPrice('large', 1, 0);
        const state = stateOf({ ledger: createLedger(mediumPrice) });
        const vm = buildSkillBuyEntry({ seasonEnd: true, state, tierTable: TABLE });
        assert.isTrue(vm.visible);
        assert.isTrue(vm.rows[0].affordable, '買得起的排第一');
        assert.equals(mediumPrice, vm.rows[0].price, '學費沿用累計計價');
        assert.isFalse(vm.rows[1].affordable, '買不起的排後面');
        assert.isTrue(largePrice > mediumPrice, '前提：large 比 medium 貴');
    });

    suite.test('點數為 0：入口顯示但不可按，附不足提示', () => {
        const vm = buildSkillBuyEntry({ seasonEnd: true, state: stateOf({ ledger: createLedger(0) }), tierTable: TABLE });
        assert.isTrue(vm.visible, '有可買戰法仍顯示，讓玩家知道');
        assert.isFalse(vm.enabled, '買不起任何一招不可按');
        assert.equals('ui.academy.skillbuy.not_enough', vm.notEnoughText!.key);
    });

    suite.test('提示折扣：列出折扣文字（不是一般價格文字）', () => {
        const state = stateOf({ hintCounts: { 't-medium-a': 2 } });
        const vm = buildSkillBuyEntry({ seasonEnd: true, state, tierTable: TABLE });
        const hinted = vm.rows.find((r) => r.id === 't-medium-a')!;
        assert.equals('ui.academy.skillbuy.price_discount', hinted.priceText.key, '有提示用折扣文字');
        assert.isTrue(hinted.priceText.args[1] as number > 0, '折扣百分比大於 0');
        const plain = vm.rows.find((r) => r.id === 't-large')!;
        assert.equals('ui.academy.skillbuy.price', plain.priceText.key, '未提示用一般文字');
    });

    suite.test('清單最多 SKILLBUY_LIST_LIMIT 列，其餘以 moreCount 表示', () => {
        const manyTable: AcademyTacticTierTable = {
            schemaVersion: 1,
            tiers: { 'm-1': 'medium', 'm-2': 'medium', 'm-3': 'medium', 'm-4': 'medium', 'm-5': 'medium' },
            secretTacticIds: [],
        };
        const state = stateOf({ poolIds: ['m-1', 'm-2', 'm-3', 'm-4', 'm-5'] });
        const vm = buildSkillBuyEntry({ seasonEnd: true, state, tierTable: manyTable });
        assert.equals(SKILLBUY_LIST_LIMIT, vm.rows.length, '列數上限');
        assert.equals(5 - SKILLBUY_LIST_LIMIT, vm.moreCount, '其餘筆數');
        assert.equals('ui.academy.skillbuy.more', vm.moreText!.key);
        assert.equals(5 - SKILLBUY_LIST_LIMIT, vm.moreText!.args[0] as number);
    });

    suite.test('本季剩餘額度扣掉已花費；舊檔缺欄位（空池、0 點）不拋錯', () => {
        const vm = buildSkillBuyEntry({
            seasonEnd: true,
            state: stateOf({ spentThisSeason: 15 }),
            tierTable: TABLE,
        });
        assert.equals(ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap - 15, vm.seasonRemainingText.args[0] as number, '扣掉已花費');

        const empty = buildSkillBuyEntry({
            seasonEnd: true,
            state: stateOf({ ledger: createLedger(0), poolIds: [], learnedIds: [] }),
            tierTable: TABLE,
        });
        assert.isFalse(empty.visible, '空池不顯示');
    });

    return suite;
}
