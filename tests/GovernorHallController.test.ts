/**
 * GovernorHallController.test.ts — 太守府畫面的 FlowView（PROG-2-0977）
 */
import { assert, TestSuite } from './TestRunner';
import { GovernorHallController } from '../assets/scripts/ui/core/GovernorHallController';
import { planTerritoryUpgrade } from '../assets/scripts/core/systems/TerritoryUpgrade';
import type { GovernorSnapshot } from '../assets/scripts/core/systems/GovernorHallView';

function snapshot(overrides: Partial<GovernorSnapshot> = {}): GovernorSnapshot {
    return {
        population: 1200,
        morale: 65,
        gold: { base: 100, populationBonus: 20, policyModifier: -5 },
        food: { base: 80, populationBonus: 10, policyModifier: 0 },
        cityTroops: { current: 7000, cap: 8000, recruitPerTurn: 300 },
        ...overrides,
    };
}

export function createGovernorHallControllerSuite(): TestSuite {
    const suite = new TestSuite('GovernorHallController (PROG-2-0977 太守府畫面)');

    suite.test('FlowView 的文字與數值來自快照（人口、民心、產出總計、兵源）', () => {
        const flow = new GovernorHallController({ snapshot: () => snapshot() }).getFlowView();
        assert.equals('人口 1200', flow.texts.govPopulation);
        assert.equals('民心 65', flow.texts.govMorale);
        assert.equals('總計 115', flow.texts.govGoldTotal);
        assert.equals('總計 90', flow.texts.govFoodTotal);
        assert.equals('目前兵源 7000 / 8000', flow.texts.govTroopStock);
        assert.equals('距離回滿 4 回合', flow.texts.govTroopRecover);
    });

    suite.test('四條流向各有文字與 active 標記，節點 id 與 key 對應', () => {
        const flow = new GovernorHallController({ snapshot: () => snapshot() }).getFlowView();
        assert.equals('本季黃金產出　115', flow.texts.govFlowGold);
        assert.equals('本季糧草產出　90', flow.texts.govFlowFood);
        assert.equals('城市兵源上限　8000', flow.texts.govFlowCityTroopCap);
        assert.equals('補兵速度　300', flow.texts.govFlowRecruitRegen);
        for (const id of ['govFlowGold', 'govFlowFood', 'govFlowCityTroopCap', 'govFlowRecruitRegen']) {
            assert.isTrue(flow.actives[id]);
        }
    });

    suite.test('現有存量與每季產出分開標示：有傳 owned 才顯示存量列（PROG-2-9861）', () => {
        const territory = (owned?: { food: number; gold: number }) => () => ({
            level: 1, maxSlots: 2, pendingLevel: null,
            plan: { ok: false, reason: 'insufficient-food' as const, targetLevel: 2, cost: { gold: 0, food: 1000 } },
            owned,
        });
        const withOwned = new GovernorHallController({ snapshot: () => snapshot(), territory: territory({ food: 300, gold: 1000 }) }).getFlowView();
        assert.equals('現有存量　金 1000　糧草 300', withOwned.texts.govStock);
        assert.isTrue(withOwned.actives.govStock);
        assert.equals('糧草不足（需 1000，現有 300）', withOwned.texts.btnUpgradeLabel);
        const without = new GovernorHallController({ snapshot: () => snapshot(), territory: territory() }).getFlowView();
        assert.equals('', without.texts.govStock);
        assert.isFalse(without.actives.govStock);
    });

    suite.test('補兵為 0 時距離回滿顯示無法回滿，不會除以零', () => {
        const flow = new GovernorHallController({
            snapshot: () => snapshot({ cityTroops: { current: 100, cap: 8000, recruitPerTurn: 0 } }),
        }).getFlowView();
        assert.equals('距離回滿 無法回滿（補兵為 0）', flow.texts.govTroopRecover);
    });

    suite.test('未傳等級資訊時為 Lv1、2 格，升級按鈕不可按', () => {
        const flow = new GovernorHallController({ snapshot: () => snapshot() }).getFlowView();
        assert.equals('太守府 Lv1', flow.texts.govLevel);
        assert.equals('內政任務格 2', flow.texts.govSlots);
        assert.equals('', flow.texts.govPending);
        assert.isFalse(flow.enabled.btnUpgrade);
        assert.isTrue(flow.actives.btnUpgrade);
    });

    suite.test('可升級時顯示目標等級與費用，按鈕可按', () => {
        const flow = new GovernorHallController({
            snapshot: () => snapshot(),
            territory: () => ({ level: 1, maxSlots: 2, pendingLevel: null, plan: planTerritoryUpgrade(1, null, 5000) }),
        }).getFlowView();
        assert.equals('升級至 Lv2（金 4000・糧草 1000）', flow.texts.btnUpgradeLabel);
        assert.isTrue(flow.enabled.btnUpgrade);
    });

    suite.test('待生效升級時顯示待生效文字，按鈕不可按並說明原因', () => {
        const flow = new GovernorHallController({
            snapshot: () => snapshot(),
            territory: () => ({ level: 1, maxSlots: 2, pendingLevel: 2, plan: planTerritoryUpgrade(1, 2, 5000) }),
        }).getFlowView();
        assert.equals('Lv2 將於季結生效', flow.texts.govPending);
        assert.equals('已有待生效的升級', flow.texts.btnUpgradeLabel);
        assert.isFalse(flow.enabled.btnUpgrade);
        assert.isTrue(flow.actives.btnUpgrade);
    });

    suite.test('黃金不足時升級按鈕停用並顯示黃金不足提示', () => {
        const flow = new GovernorHallController({
            snapshot: () => snapshot(),
            territory: () => ({ level: 1, maxSlots: 2, pendingLevel: null, plan: planTerritoryUpgrade(1, null, 5000), goldShortage: true }),
        }).getFlowView();
        assert.equals('黃金不足', flow.texts.btnUpgradeLabel);
        assert.isFalse(flow.enabled.btnUpgrade);
        assert.isTrue(flow.actives.btnUpgrade);
    });

    suite.test('糧草不足且有傳現有量時，提示顯示所需與現有', () => {
        const flow = new GovernorHallController({
            snapshot: () => snapshot(),
            territory: () => ({ level: 1, maxSlots: 2, pendingLevel: null, plan: planTerritoryUpgrade(1, null, 300), owned: { food: 300, gold: 9000 } }),
        }).getFlowView();
        assert.equals('糧草不足（需 1000，現有 300）', flow.texts.btnUpgradeLabel);
        assert.isFalse(flow.enabled.btnUpgrade);
    });

    suite.test('黃金不足且有傳現有量時，提示顯示所需與現有', () => {
        const flow = new GovernorHallController({
            snapshot: () => snapshot(),
            territory: () => ({ level: 1, maxSlots: 2, pendingLevel: null, plan: planTerritoryUpgrade(1, null, 5000), goldShortage: true, owned: { food: 5000, gold: 100 } }),
        }).getFlowView();
        assert.equals('黃金不足（需 4000，現有 100）', flow.texts.btnUpgradeLabel);
    });

    suite.test('黃金基礎值為 0（沒選商業）時顯示新手引導提示，走 i18n key', () => {
        const keys: string[] = [];
        const flow = new GovernorHallController({
            snapshot: () => snapshot({ gold: { base: 0, populationBonus: 0, policyModifier: 0 } }),
            t: (key: string) => { keys.push(key); return '去內政牆接商業任務'; },
        }).getFlowView();
        assert.equals('去內政牆接商業任務', flow.texts.govGoldHint);
        assert.isTrue(flow.actives.govGoldHint);
        assert.isTrue(keys.includes('ui.governor.goldHint'));
    });

    suite.test('黃金基礎值為 0 且沒注入 t 時退回 zh-TW 預設文字', () => {
        const flow = new GovernorHallController({
            snapshot: () => snapshot({ gold: { base: 0, populationBonus: 0, policyModifier: 0 } }),
        }).getFlowView();
        assert.equals('城庫空空如也？去內政牆接個商業任務，錢就進來啦！', flow.texts.govGoldHint);
        assert.isTrue(flow.actives.govGoldHint);
    });

    suite.test('i18n 查不到 key（回傳 key 本身）時退回預設文字', () => {
        const flow = new GovernorHallController({
            snapshot: () => snapshot({ gold: { base: 0, populationBonus: 0, policyModifier: 0 } }),
            t: (key: string) => key,
        }).getFlowView();
        assert.equals('城庫空空如也？去內政牆接個商業任務，錢就進來啦！', flow.texts.govGoldHint);
    });

    suite.test('黃金基礎值大於 0 或沒有經濟資料時不顯示提示', () => {
        const withGold = new GovernorHallController({ snapshot: () => snapshot() }).getFlowView();
        assert.equals('', withGold.texts.govGoldHint);
        assert.isFalse(withGold.actives.govGoldHint);
        const noEconomy = new GovernorHallController({ snapshot: () => snapshot({ gold: null, population: null, morale: null }) }).getFlowView();
        assert.equals('', noEconomy.texts.govGoldHint);
        assert.isFalse(noEconomy.actives.govGoldHint);
    });

    return suite;
}
