/**
 * SortieDeploy.test.ts — 出征編制、出征軍勢與糧草部署帳本 headless 測試（PROG-2-0070）
 *
 * Unity 對照：EditMode Test，驗證 SupplyManager 的 TryDeploy / OnUnitDied / OnBattleEnd 帳目。
 */
import { TestSuite, assert } from './TestRunner';
import {
    applyDeploy,
    BASE_DEPLOY_FOOD_COST,
    BASE_TACTIC_CAP,
    BASE_TACTIC_START,
    checkDeploy,
    checkFormationBloodlines,
    COMMAND_CAPACITY_FLOOR,
    computeCommandCapacity,
    computeSortiePoolMax,
    createSortieState,
    deployBlockMessage,
    finishSortie,
    formatSortieSummary,
    formatSortieLossLines,
    getDeployCost,
    getMilitiaCombatStats,
    getDeputyFoodBonus,
    getEliteDeployCap,
    getStrategistBonus,
    getTacticTpCost,
    TACTIC_TP_COST_OVERRIDE,
    getTallyGrainCost,
    MILITIA_FOOD_COST,
    MILITIA_STAT_RATIO,
    MILITIA_TROOP_COST,
    regenTactic,
    ensureTacticCapCovers,
    sortieGuaranteeOf,
    sortieShortageNotice,
    SORTIE_GUARANTEE_TROOPS,
    retireUnit,
    spendTactic,
    DEFAULT_TACTIC_TP_COST,
    STRATEGIST_TACTIC_CAP_MAX,
    STRATEGIST_TACTIC_START_MAX,
    troopsFromHp,
    UNIT_TROOP_COST,
    updateUnitTroops,
    SortieMember,
    validateSortieLoadout,
} from '../assets/scripts/core/systems/SortieDeploy';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { DEFAULT_TROOP_STATS } from '../assets/scripts/battle/runtime/BattleUnitSpawner';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { TerrainType } from '../assets/scripts/shared/CommonEnums';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { BattleSkillTargetMode } from '../shared/skill-runtime';

function deepEq(expected: unknown, actual: unknown, msg?: string): void {
    assert.equals(JSON.stringify(expected), JSON.stringify(actual), msg);
}

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({ id, name: id, faction, hp: 1000, maxSp: 100, str: 90, int: 60, lea: 80, luk: 40 });
}

export function createSortieDeploySuite(): TestSuite {
    const suite = new TestSuite('SortieDeploy');

    suite.test('帶兵上限：將階基礎 + 統率×50 + 加成，初期保底 8000', () => {
        assert.equals(COMMAND_CAPACITY_FLOOR, computeCommandCapacity({ lea: 50 }), '低統率無名將保底 8000');
        assert.equals(4000 + 90 * 50, computeCommandCapacity({ lea: 90 }));
        assert.equals(8000 + 80 * 50 + 500 + 300 + 200, computeCommandCapacity({ lea: 80, generalRank: 2, fameBonus: 500, equipmentBonus: 300, eventBonus: 200 }));
        assert.equals(20000 + 100 * 50, computeCommandCapacity({ lea: 100, generalRank: 99 }), '將階超出範圍夾住');
    });

    suite.test('出征軍勢 = min(帶兵上限, 城市兵源, 關卡上限)', () => {
        assert.equals(8000, computeSortiePoolMax(9000, 10000, 8000));
        assert.equals(6000, computeSortiePoolMax(9000, 6000, 8000));
        assert.equals(7000, computeSortiePoolMax(7000, 10000, 12000));
        assert.equals(0, computeSortiePoolMax(9000, -5, 8000), '負數兵源當 0');
    });

    suite.test('糧耗與投入兵力：一般兵種查表、虎符查品質星級、普通小兵 5 糧', () => {
        const cav = getDeployCost({ troopType: 'cavalry' });
        assert.equals(BASE_DEPLOY_FOOD_COST.CAVALRY, cav.foodCost);
        assert.equals(UNIT_TROOP_COST.CAVALRY, cav.troopCost);
        assert.equals(true, cav.isElite, '騎兵算精銳');
        assert.equals(false, getDeployCost({ troopType: 'infantry' }).isElite);
        assert.equals(BASE_DEPLOY_FOOD_COST.SIEGE, getDeployCost({ troopType: 'engineer' }).foodCost, '器械 = SIEGE');
        assert.equals(BASE_DEPLOY_FOOD_COST.PIKE, getDeployCost({ troopType: 'pikeman' }).foodCost);
        assert.equals(175, getDeployCost({ troopType: 'infantry', tally: { quality: 'SSR', star: 3 } }).foodCost);
        assert.equals(true, getDeployCost({ troopType: 'infantry', tally: { quality: 'R', star: 1 } }).isElite, '虎符部隊算精銳');
        assert.equals(20, getTallyGrainCost('XX', 9), '查不到用 fallback 20');
        assert.equals(MILITIA_FOOD_COST, getDeployCost({ troopType: 'cavalry', militia: true }).foodCost);
    });

    suite.test('精銳上限：基礎 4、攻城 +1、官職最多 +1', () => {
        assert.equals(4, getEliteDeployCap());
        assert.equals(5, getEliteDeployCap('SCENE_SIEGE'));
        assert.equals(6, getEliteDeployCap('SCENE_SIEGE', 3));
        assert.equals(5, getEliteDeployCap('SCENE_NIGHT_RAID', 1));
    });

    suite.test('三種不可部署原因分開回報，且不自動改派', () => {
        let state = createSortieState({ commandCapacity: 9000, cityTroops: 1300, food: 20 });
        const first = applyDeploy(state, 'u1', { troopType: 'cavalry' });
        assert.equals(true, first.ok);
        state = first.state;
        assert.equals(100, state.poolCurrent);
        assert.equals(2, state.food);
        const blocked = checkDeploy(state, { troopType: 'infantry' });
        assert.equals(false, blocked.ok);
        deepEq(['TROOPS_SHORT', 'FOOD_SHORT'], blocked.reasons);
        const again = applyDeploy(state, 'u2', { troopType: 'infantry' });
        assert.equals(false, again.ok);
        assert.equals(state, again.state, '不成功時帳本不變');

        let elite = createSortieState({ commandCapacity: 20000, cityTroops: 20000, stageSortieCap: 20000, food: 1000 });
        for (let i = 0; i < 4; i += 1) elite = applyDeploy(elite, `c${i}`, { troopType: 'cavalry' }).state;
        deepEq(['FIELD_UNIT_LIMIT'], checkDeploy(elite, { troopType: 'cavalry' }).reasons, '第 5 隊精銳被擋');
        assert.equals(true, checkDeploy(elite, { troopType: 'infantry' }).ok, '普通兵不佔精銳上限');
        elite = retireUnit(elite, 'c0', 0);
        assert.equals(true, checkDeploy(elite, { troopType: 'cavalry' }).ok, '精銳退場後空出名額');
    });

    suite.test('規格範例：刀盾隊剩 300/1000 退場返還 300、戰損 700，城市兵源 10000→9300', () => {
        let state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        state = { ...state };
        const deployed = applyDeploy(state, 'shield-1', { troopType: 'shield' });
        // 規格範例的刀盾隊投入 1000，這裡直接用帳本登記值驗算比例
        state = deployed.state;
        const cost = state.units['shield-1'].troopCost;
        state = updateUnitTroops(state, 'shield-1', troopsFromHp(cost, 30, 100));
        state = retireUnit(state, 'shield-1');
        const summary = finishSortie(state, 10000, 600);
        assert.equals(Math.round(cost * 0.3), summary.returnedTroops);
        assert.equals(cost - Math.round(cost * 0.3), summary.lostTroops);
        assert.equals(10000 - summary.lostTroops, summary.cityTroopsAfter);
        assert.equals(Math.ceil(summary.lostTroops / 600), summary.turnsToRecover);
        assert.equals(8000, summary.poolMax);
        assert.equals(8000 - summary.lostTroops, summary.poolRemaining);
    });

    suite.test('逐虎符回報：同卡合併投入／返還／戰損，一般兵種不列；結算面板多一行（PROG-2-1751）', () => {
        let state = createSortieState({ commandCapacity: 9000, cityTroops: 9000, food: 200 });
        const tag = { cardUid: 'card-1', name: '虎豹騎' };
        state = applyDeploy(state, 't1', { troopType: 'cavalry' }, tag).state;
        state = applyDeploy(state, 't2', { troopType: 'cavalry' }, tag).state;
        state = applyDeploy(state, 'n1', { troopType: 'infantry' }).state;
        state = retireUnit(state, 't2', 0);
        const summary = finishSortie(state, 9000);
        assert.equals(1, summary.tallyReports!.length);
        const report = summary.tallyReports![0];
        assert.equals('虎豹騎', report.name);
        assert.equals(UNIT_TROOP_COST.CAVALRY * 2, report.deployedTroops);
        assert.equals(UNIT_TROOP_COST.CAVALRY, report.returnedTroops);
        assert.equals(UNIT_TROOP_COST.CAVALRY, report.lostTroops);
        const lines = formatSortieSummary(summary);
        assert.equals(`虎豹騎：投入 ${UNIT_TROOP_COST.CAVALRY * 2}｜返還 ${UNIT_TROOP_COST.CAVALRY}｜戰損 ${UNIT_TROOP_COST.CAVALRY}`, lines[2]);
        assert.equals(3, lines.length);
        assert.equals(undefined, report.expGain, '未分勝負不列經驗');

        const won = finishSortie(state, 9000, undefined, 'win');
        assert.equals(15, won.tallyReports![0].expGain);
        assert.isTrue(formatSortieSummary(won)[2].endsWith('｜經驗 +15'));
        assert.equals(8, finishSortie(state, 9000, undefined, 'lose').tallyReports![0].expGain);
    });

    suite.test('結算補兩列：救治傷兵、陣亡用傳入的實際值（PROG-2-11831）', () => {
        assert.equals(['救治傷兵 600', '陣亡 400'].join('|'), formatSortieLossLines({ wounded: 600, killed: 400 }).join('|'));
        assert.equals(['救治傷兵 0', '陣亡 0'].join('|'), formatSortieLossLines({ wounded: 0, killed: 0 }).join('|'));
        assert.equals(['救治傷兵 0', '陣亡 0'].join('|'), formatSortieLossLines({ wounded: -3, killed: -1 }).join('|'), '負數當 0');
    });

    suite.test('戰鬥結束時場上部隊全數返還；陣亡部隊全損', () => {
        let state = createSortieState({ commandCapacity: 9000, cityTroops: 9000, food: 200 });
        state = applyDeploy(state, 'a', { troopType: 'infantry' }).state;
        state = applyDeploy(state, 'b', { troopType: 'archer' }).state;
        state = retireUnit(state, 'b', 0);
        const summary = finishSortie(state, 9000);
        assert.equals(UNIT_TROOP_COST.INFANTRY, summary.returnedTroops);
        assert.equals(UNIT_TROOP_COST.ARCHER, summary.lostTroops);
        assert.equals(BASE_DEPLOY_FOOD_COST.INFANTRY + BASE_DEPLOY_FOOD_COST.ARCHER, summary.foodSpent);
        assert.equals(0, finishSortie(createSortieState({ commandCapacity: 1, cityTroops: 1, food: 0 }), 100).turnsToRecover);
    });

    suite.test('出征編制：角色鎖與同名武將（同血統）拒絕', () => {
        assert.equals(true, validateSortieLoadout({ commanderUid: 'a', strategistUid: 'b', deputyUid: null }).ok);
        deepEq(['ROLE_LOCK'], validateSortieLoadout({ commanderUid: 'a', strategistUid: 'a', deputyUid: null }).issues);
        deepEq(['MISSING_COMMANDER'], validateSortieLoadout({ commanderUid: '', strategistUid: 'b', deputyUid: null }).issues);
        const members = [{ id: 'a', bloodlineId: 'zhao-yun' }, { id: 'b', bloodlineId: 'zhao-yun' }, { id: 'c' }];
        deepEq(['SAME_BLOODLINE'], validateSortieLoadout({ commanderUid: 'a', strategistUid: 'b', deputyUid: 'c' }, members).issues);
        deepEq(['UNKNOWN_GENERAL'], validateSortieLoadout({ commanderUid: 'a', strategistUid: 'x', deputyUid: null }, members).issues);
    });

    suite.test('參謀官 / 後勤官加成依規格公式並有上限', () => {
        deepEq({ maxTacticBonus: 9, startTacticBonus: 4 }, getStrategistBonus({ id: 's', int: 100, pol: 40 }));
        deepEq({ maxTacticBonus: 30, startTacticBonus: 15 }, getStrategistBonus({ id: 's', int: 400, pol: 200 }));
        deepEq({ maxTacticBonus: 0, startTacticBonus: 0 }, getStrategistBonus(null));
        // 0.03 + 80×0.001 + 50×0.0006 = 0.14
        assert.equals(Math.floor(1000 * 0.14), getDeputyFoodBonus({ id: 'd', lea: 80, pol: 50 }, 1000).foodCapBonus);
        assert.equals(180, getDeputyFoodBonus({ id: 'd', lea: 300, pol: 300 }, 1000).foodCapBonus, '上限 18%');
        const state = createSortieState({ commandCapacity: 9000, cityTroops: 9000, food: 300, foodBonus: 42 });
        assert.equals(342, state.food);
        assert.equals(342, state.maxFood);
    });

    suite.test('提示文案', () => {
        assert.equals('軍勢不足，無法派出 騎兵。', deployBlockMessage('TROOPS_SHORT', '騎兵'));
        assert.equals('糧草不足，無法派出 騎兵。', deployBlockMessage('FOOD_SHORT', '騎兵'));
        assert.equals('場上部隊已滿，請先等待退場或撤回部隊。', deployBlockMessage('FIELD_UNIT_LIMIT', '騎兵'));
    });

    suite.test('BattleController：有出征帳本時部署扣軍勢與糧草，不足回報原因；陣亡部隊列入戰損', () => {
        services().initialize();
        const ctrl = new BattleController();
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        assert.equals(null, ctrl.getSortieState(), '沒設定帳本時維持舊版');
        ctrl.configureSortie({ commandCapacity: 9000, cityTroops: 1500, food: 40 });
        assert.equals(40, services().battle.getSnapshot().playerFood, 'HUD 糧草改顯示本場糧草');
        assert.equals(40, services().battle.getMaxFood());

        const first = ctrl.tryDeployTroop(TroopType.Cavalry, 0);
        assert.equals(true, first.ok);
        const state = ctrl.getSortieState()!;
        assert.equals(1500 - UNIT_TROOP_COST.CAVALRY, state.poolCurrent);
        assert.equals(40 - BASE_DEPLOY_FOOD_COST.CAVALRY, services().battle.getSnapshot().playerFood);

        services().battle.nextTurn();
        assert.equals(40 - BASE_DEPLOY_FOOD_COST.CAVALRY, services().battle.getSnapshot().playerFood, '帳本模式不每回合補糧');
        ctrl['turnManager'].refreshForNextTurn();
        const blocked = ctrl.tryDeployTroop(TroopType.Infantry, 1);
        assert.equals(false, blocked.ok);
        assert.equals('troops-short', blocked.reason);
        deepEq(['troops-short'], blocked.reasons);

        // 騎兵陣亡（從場上移除）→ 全損
        ctrl.state.removeUnit(first.unit!.id);
        const summary = ctrl.finishSortie(1500)!;
        assert.equals(UNIT_TROOP_COST.CAVALRY, summary.lostTroops);
        assert.equals(0, summary.returnedTroops);
        assert.equals(1500 - UNIT_TROOP_COST.CAVALRY, summary.cityTroopsAfter);

        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        assert.equals(null, ctrl.getSortieState(), '新的一場清掉帳本');
    });

    suite.test('參謀官加成：智力 0.7 + 政治 0.5 → 計謀點上限與開局補點，套進本場帳本', () => {
        const bonus = getStrategistBonus({ id: 's', int: 60, pol: 40, lea: 0 } as SortieMember);
        assert.equals(6, bonus.maxTacticBonus, '62 / 10 = 6');
        assert.equals(3, bonus.startTacticBonus, '6 × 0.5 = 3');
        const state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100, strategistBonus: bonus });
        assert.equals(BASE_TACTIC_CAP + 6, state.tacticMax);
        assert.equals(BASE_TACTIC_START + 3, state.tacticCurrent);
        const none = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        assert.equals(BASE_TACTIC_CAP, none.tacticMax, '沒有參謀官只有基礎上限');
        assert.equals(BASE_TACTIC_START, none.tacticCurrent);
    });

    suite.test('參謀官加成封頂：上限不超過 30 + 30、開局不超過上限', () => {
        const huge = getStrategistBonus({ id: 's', int: 999, pol: 999, lea: 0 } as SortieMember);
        assert.equals(STRATEGIST_TACTIC_CAP_MAX, huge.maxTacticBonus);
        assert.equals(STRATEGIST_TACTIC_START_MAX, huge.startTacticBonus);
        const state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100, strategistBonus: huge });
        assert.equals(BASE_TACTIC_CAP + STRATEGIST_TACTIC_CAP_MAX, state.tacticMax);
        assert.equals(BASE_TACTIC_START + STRATEGIST_TACTIC_START_MAX, state.tacticCurrent);
        assert.equals(true, state.tacticCurrent <= state.tacticMax);
    });

    suite.test('計謀點花費：足夠才扣，不足回報 TACTIC_SHORT 且不扣', () => {
        const state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        const ok = spendTactic(state, 10);
        assert.equals(true, ok.ok);
        assert.equals(BASE_TACTIC_START - 10, ok.state.tacticCurrent);
        assert.equals(10, (ok as { spent: number }).spent);
        const short = spendTactic(ok.state, 999);
        assert.equals(false, short.ok);
        assert.equals('TACTIC_SHORT', short.ok ? '' : short.reason);
        assert.equals(ok.state.tacticCurrent, short.state.tacticCurrent, '失敗時帳本不變');
        assert.equals(true, spendTactic(state, 0).ok, '0 成本視為免費');
    });

    suite.test('計謀點回復：每回合 +regen，不超過上限', () => {
        let state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100, strategistBonus: { maxTacticBonus: 0, startTacticBonus: 0 } });
        state = { ...state, tacticCurrent: state.tacticMax - 1 };
        state = regenTactic(state);
        assert.equals(state.tacticMax, state.tacticCurrent, '回復到上限為止');
        const full = regenTactic(state);
        assert.equals(state.tacticMax, full.tacticCurrent);
        assert.equals(true, full === state, '已滿時回傳同一物件');
    });

    suite.test('兵源不足：出征軍勢補到一隊步兵，可派一隊步兵，戰損不扣城市兵源', () => {
        const state = createSortieState({ commandCapacity: 8000, cityTroops: 120, food: 100 });
        assert.equals(SORTIE_GUARANTEE_TROOPS, state.poolMax);
        assert.equals(SORTIE_GUARANTEE_TROOPS - 120, state.guaranteedTroops ?? 0);
        const check = checkDeploy(state, { troopType: TroopType.Infantry });
        assert.equals(true, check.ok, '保底後至少派得出一隊步兵');
        const deployed = applyDeploy(state, 'u1', { troopType: TroopType.Infantry }).state;
        const wiped = updateUnitTroops(deployed, 'u1', 0);
        const summary = finishSortie(wiped, 120);
        assert.equals(500, summary.lostTroops);
        assert.equals(0, summary.cityTroopsAfter, '城市只賠自己出的 120');
        const half = finishSortie(updateUnitTroops(deployed, 'u1', 300), 120);
        assert.equals(120, half.cityTroopsAfter, '戰損 200 全由保底兵力吸收');
        assert.equals(true, sortieShortageNotice(120).length > 0);
    });

    suite.test('教學戰軍勢下限：不足時補到下限且算保底；本來就夠則不補（PROG-2-9321）', () => {
        const low = createSortieState({ commandCapacity: 3000, cityTroops: 10000, food: 100, tutorialPoolMin: 8000 });
        assert.equals(8000, low.poolMax);
        assert.equals(5000, low.guaranteedTroops ?? 0, '補上的 5000 不扣城市兵源');
        const enough = createSortieState({ commandCapacity: 6000, cityTroops: 10000, food: 100, tutorialPoolMin: 4000 });
        assert.equals(6000, enough.poolMax);
        assert.equals(undefined, enough.guaranteedTroops);
    });

    suite.test('兵源足夠：不補保底、沒有提示、戰損照扣城市兵源', () => {
        const state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        assert.equals(undefined, state.guaranteedTroops);
        assert.equals(0, sortieGuaranteeOf(SORTIE_GUARANTEE_TROOPS));
        assert.equals('', sortieShortageNotice(813));
        const deployed = applyDeploy(state, 'u1', { troopType: TroopType.Infantry }).state;
        const summary = finishSortie(updateUnitTroops(deployed, 'u1', 100), 10000);
        assert.equals(9600, summary.cityTroopsAfter);
    });

    suite.test('計謀點上限墊高：成本高於上限時墊到剛好付得起，否則不動', () => {
        const state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        const raised = ensureTacticCapCovers(state, state.tacticMax + 5);
        assert.equals(state.tacticMax + 5, raised.tacticMax);
        assert.equals(state.tacticCurrent, raised.tacticCurrent, '目前點數不變');
        assert.equals(true, ensureTacticCapCovers(state, state.tacticMax) === state, '付得起時回傳同一物件');
        assert.equals(true, ensureTacticCapCovers(state, -3) === state, '負數成本視為 0');
    });

    suite.test('計謀點：沒帶參謀官時，成本最高的自帶戰法也能在回合上限內存夠', () => {
        let state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        const cost = getTacticTpCost('tactic-insp-shield');
        assert.equals(true, cost > state.tacticMax, '前提：護盾成本（35）高於基礎上限');
        state = ensureTacticCapCovers(state, cost);
        let turns = 0;
        while (state.tacticCurrent < cost && turns < 30) { state = regenTactic(state); turns += 1; }
        assert.equals(true, spendTactic(state, cost).ok);
        assert.equals(true, turns <= 6, `應在第 6 回合前存夠，實際 ${turns}`);
    });

    suite.test('計謀起手 20 點、火計 25 點：一般戰第 2 回合起即付得起（PROG-2-10074）', () => {
        assert.equals(20, BASE_TACTIC_START);
        assert.equals(25, getTacticTpCost('tactic-fire-scheme'));
        let state = createSortieState({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        assert.equals(false, spendTactic(state, 25).ok, '開場 20 點付不起火計');
        state = regenTactic(state);
        assert.equals(true, spendTactic(state, 25).ok, '第 2 回合（+5 後）付得起火計');
    });

    suite.test('戰鬥控制器：參謀官計謀點進帳本，花費與回合回復生效', () => {
        const ctrl = new BattleController();
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        ctrl.configureSortie({ commandCapacity: 8000, cityTroops: 10000, food: 100, strategistBonus: { maxTacticBonus: 6, startTacticBonus: 3 } });
        const start = ctrl.getSortieState()!;
        assert.equals(BASE_TACTIC_START + 3, start.tacticCurrent);
        assert.equals(true, ctrl.trySpendTacticPoints(5).ok);
        assert.equals(BASE_TACTIC_START + 3 - 5, ctrl.getSortieState()!.tacticCurrent);
        const short = ctrl.trySpendTacticPoints(999);
        assert.equals(false, short.ok);
        assert.equals('TACTIC_SHORT', short.reason ?? '');

        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        assert.equals(true, ctrl.trySpendTacticPoints(999).ok, '沒有帳本（內建 demo 武將）不擋計謀點');
    });

    suite.test('普通小兵：攻防為基礎兵種 40%（捨去小數），扣 5 糧、300 兵，不算精銳', () => {
        const stats = getMilitiaCombatStats({ attack: 1000, defense: 850 });
        assert.equals(400, stats.attack);
        assert.equals(340, stats.defense);
        assert.equals(0, getMilitiaCombatStats({ attack: -5, defense: 0 }).attack, '負數夾成 0');
        const cost = getDeployCost({ troopType: TroopType.Infantry, militia: true });
        assert.equals(MILITIA_FOOD_COST, cost.foodCost);
        assert.equals(MILITIA_TROOP_COST, cost.troopCost);
        assert.equals(false, cost.isElite);
    });

    suite.test('出征帳本：戰法需先付計謀點，點數不足不施放且不扣精力；成功後扣計謀點', () => {
        services().initialize();
        const ctrl = new BattleController();
        const playerGeneral = new GeneralUnit({ id: 'guan-yu', name: 'guan-yu', faction: Faction.Player, hp: 1000, maxSp: 100, initialSp: 100, str: 100, int: 90, lea: 90, skillId: 'guan-yu-slash', battlePrimarySkillId: 'guan-yu-slash' });
        const enemyGeneral = new GeneralUnit({ id: 'lu-bu', name: 'lu-bu', faction: Faction.Enemy, hp: 1000, maxSp: 100, initialSp: 100, str: 100, int: 90, lea: 90, skillId: 'lu-bu-rampage', battlePrimarySkillId: 'lu-bu-rampage' });
        ctrl.initBattle(playerGeneral, enemyGeneral);
        ctrl.configureSortie({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        const anchor = new TroopUnit('enemy-anchor', TroopType.Infantry, Faction.Enemy, { hp: 50000, attack: 30, defense: 10, moveRange: 1, attackRange: 1 });
        anchor.moveTo(2, 3);
        ctrl.state.addUnit(anchor);
        playerGeneral.currentSp = playerGeneral.maxSp;

        let effects = 0, spends = 0;
        const off = services().event.on(EVENT_NAMES.GeneralSkillEffect, () => { effects += 1; });
        const spend = ctrl.trySpendTacticPoints.bind(ctrl);
        ctrl.trySpendTacticPoints = cost => { spends += 1; return spend(cost); };
        assert.equals(DEFAULT_TACTIC_TP_COST, getTacticTpCost(null));
        ctrl['sortie']!.tacticCurrent = DEFAULT_TACTIC_TP_COST - 1;
        const refused = ctrl.triggerGeneralSkill({ targetMode: BattleSkillTargetMode.Line, targetUnitUid: 'enemy-anchor' });
        assert.equals(false, refused);
        assert.equals(playerGeneral.maxSp, playerGeneral.currentSp, '點數不足不扣精力');
        assert.equals(DEFAULT_TACTIC_TP_COST - 1, ctrl.getSortieState()!.tacticCurrent);
        assert.equals(0, effects, '不足不產生效果');
        assert.equals(0, spends, '不足不進扣點入口');
        assert.equals(false, ctrl.getPlayerTacticPointState().enabled);

        ctrl['sortie']!.tacticCurrent = 40;
        const cast = ctrl.triggerGeneralSkill({ targetMode: BattleSkillTargetMode.Line, targetUnitUid: 'enemy-anchor' });
        assert.equals(true, cast);
        assert.equals(40 - DEFAULT_TACTIC_TP_COST, ctrl.getSortieState()!.tacticCurrent);
        assert.equals(1, spends, '成功只扣一次');
        assert.greaterOrEqual(1, effects);
        ctrl['sortie']!.tacticCurrent = DEFAULT_TACTIC_TP_COST - 1;
        ctrl.advanceTurn(); ctrl.finalizeAdvanceTurn();
        assert.equals(true, ctrl.getPlayerTacticPointState().enabled, '回合回復後可支付');
        playerGeneral.currentSp = playerGeneral.maxSp;
        assert.equals(true, ctrl.triggerGeneralSkill({ targetMode: BattleSkillTargetMode.Line, targetUnitUid: 'enemy-anchor' }));
        assert.equals(2, spends, '回復後施放仍只扣一次');
        off();
    });

    suite.test('計謀點計價單一來源：指定 tacticId 時，UI 預檢與實際施放用同一個成本', () => {
        services().initialize();
        const ctrl = new BattleController();
        const pg = new GeneralUnit({ id: 'guan-yu', name: 'guan-yu', faction: Faction.Player, hp: 1000, maxSp: 100, initialSp: 100, str: 100, int: 90, lea: 90, skillId: 'guan-yu-slash', battlePrimarySkillId: 'guan-yu-slash' });
        const eg = new GeneralUnit({ id: 'lu-bu', name: 'lu-bu', faction: Faction.Enemy, hp: 1000, maxSp: 100, initialSp: 100, str: 100, int: 90, lea: 90, skillId: 'lu-bu-rampage', battlePrimarySkillId: 'lu-bu-rampage' });
        ctrl.initBattle(pg, eg);
        ctrl.configureSortie({ commandCapacity: 8000, cityTroops: 10000, food: 100 });
        const anchor = new TroopUnit('enemy-anchor', TroopType.Infantry, Faction.Enemy, { hp: 50000, attack: 30, defense: 10, moveRange: 1, attackRange: 1 });
        anchor.moveTo(2, 3);
        ctrl.state.addUnit(anchor);
        pg.currentSp = pg.maxSp;
        const overrides = TACTIC_TP_COST_OVERRIDE as Record<string, number>;
        overrides['qa-expensive'] = 50;
        try {
            ctrl['sortie']!.tacticCurrent = 40;
            assert.equals(true, ctrl.getPlayerTacticPointState().enabled, '預設戰法 30 點，40 點付得起');
            assert.equals(false, ctrl.getPlayerTacticPointState({ tacticId: 'qa-expensive' }).enabled, '指定 50 點戰法，UI 預檢也要說付不起');
            const refused = ctrl.triggerGeneralSkill({ tacticId: 'qa-expensive', targetMode: BattleSkillTargetMode.Line, targetUnitUid: 'enemy-anchor' });
            assert.equals(false, refused, '施放端與預檢同一來源，同樣拒絕');
            assert.equals(pg.maxSp, pg.currentSp, '被拒不扣精力');
            assert.equals(40, ctrl.getSortieState()!.tacticCurrent, '被拒不扣計謀點');
        } finally {
            delete overrides['qa-expensive'];
        }
    });

    suite.test('內建 demo 無帳本：實際施放不受計謀點限制', () => {
        services().initialize();
        const ctrl = new BattleController();
        const pg = new GeneralUnit({ id: 'guan-yu', name: 'demo', faction: Faction.Player, hp: 1000,
            maxSp: 100, initialSp: 100, str: 100, int: 90, lea: 90, skillId: 'guan-yu-slash', battlePrimarySkillId: 'guan-yu-slash' });
        const eg = new GeneralUnit({ id: 'enemy', name: 'enemy', faction: Faction.Enemy, hp: 1000 });
        ctrl.initBattle(pg, eg);
        pg.currentSp = pg.maxSp;
        const target = new TroopUnit('demo-target', TroopType.Infantry, Faction.Enemy,
            { hp: 5000, attack: 30, defense: 10, moveRange: 1, attackRange: 1 });
        target.moveTo(2, 3); ctrl.state.addUnit(target);
        assert.equals(null, ctrl.getSortieState());
        assert.equals(true, ctrl.getPlayerTacticPointState().enabled, 'demo point availability');
        assert.equals(true, ctrl.triggerGeneralSkill({ targetMode: BattleSkillTargetMode.Line, targetUnitUid: target.id }), 'demo actual cast');
        assert.equals(null, ctrl.getSortieState());
    });

    suite.test('普通小兵部署：扣 300 兵與 5 糧，單位攻擊為基礎 40%，不影響一般兵種', () => {
        services().initialize();
        const ctrl = new BattleController();
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        ctrl.configureSortie({ commandCapacity: 9000, cityTroops: 10000, food: 40 });
        const poolBefore = ctrl.getSortieState()!.poolCurrent;

        const militia = ctrl.tryDeployTroop(TroopType.Infantry, 0, undefined, { militia: true });
        assert.equals(true, militia.ok);
        const baseAttack = DEFAULT_TROOP_STATS[TroopType.Infantry].attack;
        assert.equals(Math.floor(baseAttack * MILITIA_STAT_RATIO), militia.unit!.attack);
        assert.equals(poolBefore - MILITIA_TROOP_COST, ctrl.getSortieState()!.poolCurrent);
        assert.equals(40 - MILITIA_FOOD_COST, services().battle.getSnapshot().playerFood);

        ctrl['turnManager'].refreshForNextTurn();
        const regular = ctrl.tryDeployTroop(TroopType.Infantry, 1);
        assert.equals(true, regular.ok);
        assert.equals(baseAttack, regular.unit!.attack, '一般兵種不受影響');
    });

    suite.test('移動修正含兵種 × 地形：騎兵在山地 −2 格，一般步兵不變', () => {
        services().initialize();
        const ctrl = new BattleController();
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        const cavalry = new TroopUnit('cav-test', TroopType.Cavalry, Faction.Player, { hp: 100, attack: 30, defense: 10, moveRange: 2, attackRange: 1 });
        cavalry.moveTo(0, 2);
        const infantry = new TroopUnit('inf-test', TroopType.Infantry, Faction.Player, { hp: 100, attack: 30, defense: 10, moveRange: 1, attackRange: 1 });
        infantry.moveTo(0, 2);
        const resolver = ctrl['combatResolver'];
        const base = resolver.getUnitAptitude(cavalry).moveDelta;
        ctrl.state.getCell(0, 2)!.terrain = TerrainType.Mountain;
        assert.equals(base - 2, resolver.getUnitMoveDelta(cavalry));
        assert.equals(resolver.getUnitAptitude(infantry).moveDelta, resolver.getUnitMoveDelta(infantry));
    });

    suite.test('防禦地形修正：步兵在山地防禦 ×1.3，平原與騎兵不變', () => {
        services().initialize();
        const ctrl = new BattleController();
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        const infantry = new TroopUnit('inf-def', TroopType.Infantry, Faction.Player, { hp: 100, attack: 30, defense: 10, moveRange: 1, attackRange: 1 });
        infantry.moveTo(0, 3);
        const cavalry = new TroopUnit('cav-def', TroopType.Cavalry, Faction.Player, { hp: 100, attack: 30, defense: 10, moveRange: 2, attackRange: 1 });
        cavalry.moveTo(1, 3);
        const resolver = ctrl['combatResolver'];
        assert.equals(1, resolver.getUnitTerrainDefenseMultiplier(infantry), '預設平原為 1');
        ctrl.state.getCell(0, 3)!.terrain = TerrainType.Mountain;
        ctrl.state.getCell(1, 3)!.terrain = TerrainType.Mountain;
        assert.equals(1.3, resolver.getUnitTerrainDefenseMultiplier(infantry));
        assert.equals(1, resolver.getUnitTerrainDefenseMultiplier(cavalry), '騎兵山地無防禦加成');
    });

    suite.test('射程地形修正：弓兵水域射程 −1（最少保留 1），平原不變，步兵不受影響', () => {
        services().initialize();
        const ctrl = new BattleController();
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        const archer = new TroopUnit('archer-range', TroopType.Archer, Faction.Player, { hp: 80, attack: 30, defense: 15, moveRange: 1, attackRange: 2 });
        archer.moveTo(0, 4);
        const infantry = new TroopUnit('inf-range', TroopType.Infantry, Faction.Player, { hp: 100, attack: 30, defense: 10, moveRange: 1, attackRange: 1 });
        infantry.moveTo(1, 4);
        const resolver = ctrl['combatResolver'];
        assert.equals(2, resolver['getEffectiveAttackRange'](archer), '平原弓兵射程 2');
        ctrl.state.getCell(0, 4)!.terrain = TerrainType.River;
        assert.equals(1, resolver['getEffectiveAttackRange'](archer), '水域弓兵射程 −1');
        ctrl.state.getCell(1, 4)!.terrain = TerrainType.River;
        assert.equals(1, resolver['getEffectiveAttackRange'](infantry), '步兵水域不變');
    });

    suite.test('帶兵上限（TERM-03）：將階與名聲進入 Command_Capacity，缺欄位時與舊值相同', () => {
        const base = computeCommandCapacity({ lea: 200 });
        assert.equals(base, computeCommandCapacity({ lea: 200, generalRank: 0, fameBonus: 0 }), '缺欄位等同 0');
        assert.isTrue(computeCommandCapacity({ lea: 200, generalRank: 3 }) > base, '將階越高帶兵越多');
        assert.equals(base + 300, computeCommandCapacity({ lea: 200, fameBonus: 300 }), '名聲直接加成');
    });

    suite.test('整隊血統（SAME-02）：同 Bloodline_ID 不可同場，無血統者不參與比對', () => {
        assert.isTrue(checkFormationBloodlines(['liu', 'guan', 'zhang']).ok, '三個不同血統應通過');
        assert.isTrue(checkFormationBloodlines([undefined, undefined, 'liu']).ok, '沒有血統的武將略過');
        const dup = checkFormationBloodlines(['liu', 'guan', 'liu']);
        assert.isFalse(dup.ok, '同血統應拒絕');
        assert.isTrue(dup.issues.includes('SAME_BLOODLINE'));
    });

    suite.test('整隊血統（SAME-02）：createSortieState 遇到同血統整隊直接拒絕建立帳本', () => {
        const base = { commandCapacity: 100, cityTroops: 20000, food: 1000 };
        assert.throws(() => createSortieState({ ...base, formationBloodlineIds: ['liu', 'liu'] }), '同血統應拋錯');
        assert.isTrue(createSortieState({ ...base, formationBloodlineIds: ['liu', 'guan'] }).poolMax > 0, '不同血統可建立');
    });

    return suite;
}
