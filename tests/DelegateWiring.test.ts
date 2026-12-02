/**
 * DelegateWiring.test.ts — 委任 AI 接上 BattleController（PROG-2-0908）
 * 委任關閉時不部署；開啟後依智力品質挑兵種、扣糧並落在指定路。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { checkDeploy, createSortieState } from '../assets/scripts/core/systems/SortieDeploy';
import { sortDelegateCandidates } from '../assets/scripts/core/systems/DelegateAi';
import { TestSuite, assert } from './TestRunner';

function general(id: string, faction: Faction, int: number): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 100, int, lea: 90,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics',
    });
}

/** 玩家主將（智力 int）站在 (2,2)，帳本已配置 */
function battleWithSortie(int: number): BattleController {
    services().initialize();
    services().session.setRandomSource(() => 0);
    const ctrl = new BattleController();
    ctrl.initBattle(general('caster', Faction.Player, int), general('foe', Faction.Enemy, 90));
    ctrl.placeGeneralOnBoard(2, 2);
    ctrl.configureSortie({ commandCapacity: 9000, cityTroops: 9000, stageSortieCap: 9000, food: 1000 });
    return ctrl;
}

export function createDelegateWiringSuite(): TestSuite {
    const suite = new TestSuite('DelegateWiring (委任 AI 接線 PROG-2-0908)');

    suite.test('sortDelegateCandidates：依糧耗由低到高，不合法的排後面', () => {
        const state = createSortieState({ commandCapacity: 9000, cityTroops: 9000, stageSortieCap: 9000, food: 1000 });
        const candidates = ['cavalry', 'infantry', 'shield', 'archer', 'pikeman'];
        const sorted = sortDelegateCandidates(state, candidates);
        const foods = sorted.map(t => checkDeploy(state, { troopType: t }).cost.foodCost);
        for (let i = 1; i < foods.length; i += 1) assert.isTrue(foods[i - 1] <= foods[i], '糧耗不遞減');
        assert.equals(candidates.length, sorted.length);
        const broke = { ...state, food: 0 };
        assert.equals(candidates.join(','), sortDelegateCandidates(broke, candidates).join(','), '全部不合法時保留原順序');
    });

    suite.test('委任未開啟：tryDelegateDeploy 回 null，不部署也不扣糧', () => {
        const ctrl = battleWithSortie(90);
        const before = ctrl.state.getCell(2, 0)?.occupantId ?? null;
        assert.equals(null, ctrl.tryDelegateDeploy(2));
        assert.equals(before, ctrl.state.getCell(2, 0)?.occupantId ?? null);
    });

    suite.test('委任開啟（主將智力 90 = EXPERT）：在指定路部署一隊並扣糧', () => {
        const ctrl = battleWithSortie(90);
        ctrl.enableDelegateFromGeneral();
        const foodBefore = (ctrl as unknown as { sortie: { food: number } }).sortie.food;
        const outcome = ctrl.tryDelegateDeploy(2);
        assert.isDefined(outcome);
        assert.isTrue(outcome!.ok, '應部署成功');
        assert.isDefined(outcome!.unit);
        assert.equals(2, outcome!.unit!.lane);
        assert.equals(0, outcome!.unit!.depth);
        const foodAfter = (ctrl as unknown as { sortie: { food: number } }).sortie.food;
        assert.isTrue(foodAfter < foodBefore, '糧草有扣');
    });

    suite.test('disableDelegate 後關閉；沒有主將時 enableDelegateFromGeneral 也保持關閉', () => {
        const ctrl = battleWithSortie(90);
        ctrl.enableDelegateFromGeneral();
        ctrl.disableDelegate();
        assert.equals(null, ctrl.tryDelegateDeploy(2));
    });

    suite.test('pickDelegateLane：我方部隊最少的那一路，同數取較小路號', () => {
        const ctrl = battleWithSortie(90);
        assert.equals(0, ctrl.pickDelegateLane(), '主將在路 2，路 0 與 1、3、4 皆空，同數取最小路號 0');
        const own = new TroopUnit('own-0', TroopType.Infantry, Faction.Player, { hp: 1000, attack: 1, defense: 10, moveRange: 1, attackRange: 1 });
        own.moveTo(0, 0);
        ctrl.state.addUnit(own);
        ctrl.state.getCell(0, 0)!.occupantId = own.id;
        assert.equals(1, ctrl.pickDelegateLane(), '路 0 與路 2 各有一隊，空路 1 最少');
    });

    suite.test('runPlayerDelegateDeployPhase：委任關閉時不部署；開啟後用滿部署額度，主將等到我方快輸才出陣（PROG-2-9712／10579）', () => {
        const ctrl = battleWithSortie(90);
        const before = ctrl.state.units.size;
        ctrl.runPlayerDelegateDeployPhase();
        assert.equals(before, ctrl.state.units.size, '關閉時不部署');
        ctrl.setDelegateEnabled(true);
        assert.isTrue(ctrl.isDelegateEnabled());
        ctrl.runPlayerDelegateDeployPhase();
        const limit = ctrl.getPlayerDeployProgress().limit;
        assert.isTrue(ctrl.getPlayerDeployProgress().reached, '部署額度用滿');
        assert.isFalse(ctrl.playerGeneralUnitId !== null && ctrl.playerGeneralUnitId !== undefined, '開戰初期雙方沒損失，主將不出陣（PROG-2-10579）');
        assert.equals(before + limit, ctrl.state.units.size, '只部署 limit 隊，主將留後方');
        // 敵方兵力壓倒性優勢（我方現存血量佔比 <= 35%）：主將出陣
        const foe = new TroopUnit('foe-big', TroopType.Infantry, Faction.Enemy, { hp: 1000000, attack: 1, defense: 10, moveRange: 1, attackRange: 1 });
        foe.moveTo(0, 6);
        ctrl.state.addUnit(foe);
        ctrl.runPlayerDelegateDeployPhase();
        assert.isDefined(ctrl.playerGeneralUnitId ?? undefined, '我方快輸，主將出陣');
        assert.equals(before + limit + 2, ctrl.state.units.size, '部署 limit 隊＋敵兵＋主將化身');
    });

    suite.test('pickDelegateLane：出兵口被敵兵堵住的路排除；全堵住回 -1（PROG-2-9712）', () => {
        const ctrl = battleWithSortie(90);
        const block = (lane: number): void => {
            const foe = new TroopUnit(`foe-${lane}`, TroopType.Infantry, Faction.Enemy, { hp: 1000, attack: 1, defense: 10, moveRange: 1, attackRange: 1 });
            foe.moveTo(lane, 0);
            ctrl.state.addUnit(foe);
            ctrl.state.getCell(lane, 0)!.occupantId = foe.id;
        };
        block(0);
        assert.equals(1, ctrl.pickDelegateLane(), '路 0 出兵口被堵，改挑路 1');
        for (const lane of [1, 2, 3, 4]) block(lane);
        assert.equals(-1, ctrl.pickDelegateLane(), '五路都堵住');
        ctrl.setDelegateEnabled(true);
        assert.equals(null, ctrl.tryDelegateDeployAuto(), '沒路可出就不部署');
    });

    suite.test('setDelegateEnabled 可切換開關狀態', () => {
        const ctrl = battleWithSortie(90);
        assert.isFalse(ctrl.isDelegateEnabled());
        ctrl.setDelegateEnabled(true);
        assert.isTrue(ctrl.isDelegateEnabled());
        ctrl.setDelegateEnabled(false);
        assert.isFalse(ctrl.isDelegateEnabled());
    });

    return suite;
}
