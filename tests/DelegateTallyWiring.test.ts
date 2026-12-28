/**
 * DelegateTallyWiring.test.ts — 委任代打放虎符接線（PROG-2-1982）
 * 開關關：與原本逐步相同（不放虎符）；開關開：有同兵種虎符且規則說放，就以虎符部隊出陣並從手牌移除。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { DEPLOY_SUGGESTION_CANDIDATES } from '../assets/scripts/core/systems/SortieDeploy';
import { buildMilitiaHandCard } from '../assets/scripts/core/config/TallyCardCatalog';
import { buildTallyCards, delegateTallyHandOf, getTallyCardCatalogIds } from '../assets/scripts/battle/views/BattleSceneLoader';
import { TestSuite, assert } from './TestRunner';

function general(id: string, faction: Faction, int: number): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 100, int, lea: 90,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics',
    });
}

function battle(int: number, food = 1000): BattleController {
    services().initialize();
    services().session.setRandomSource(() => 0);
    const ctrl = new BattleController();
    ctrl.initBattle(general('caster', Faction.Player, int), general('foe', Faction.Enemy, 90));
    ctrl.placeGeneralOnBoard(2, 2);
    ctrl.configureSortie({ commandCapacity: 9000, cityTroops: 9000, stageSortieCap: 9000, food });
    ctrl.enableDelegateFromGeneral();
    return ctrl;
}

/** 每個可委任兵種各配一張虎符，不依賴委任實際挑哪個兵種 */
function handWithEveryType(): Array<{ troopType: TroopType; ref: { cardUid: string; templateId: string; quality: string }; name: string }> {
    return DEPLOY_SUGGESTION_CANDIDATES.map((troopType, i) => ({
        troopType: troopType as TroopType,
        ref: { cardUid: `card-${i}`, templateId: `tpl-${i}`, quality: 'R' },
        name: `虎符${i}`,
    }));
}

export function createDelegateTallyWiringSuite(): TestSuite {
    const suite = new TestSuite('DelegateTallyWiring (委任代打放虎符 PROG-2-1982)');

    suite.test('開關預設關：有虎符手牌也不放，行為與原本相同（普通部隊、手牌不動）', () => {
        const ctrl = battle(90);
        assert.isFalse(ctrl.delegateTallyEnabled, '預設關');
        ctrl.delegateTallyHand = handWithEveryType();
        ctrl.enemyGeneralUnitId = 'foe';
        const outcome = ctrl.tryDelegateDeployAuto();
        assert.isTrue(!!outcome && outcome.ok, '應照常部署普通部隊');
        assert.isFalse(!!outcome!.unit!.tallyId, '不應帶虎符');
        assert.equals(0, ctrl.deployedTallyIds.length);
        assert.equals(DEPLOY_SUGGESTION_CANDIDATES.length, ctrl.delegateTallyHand.length, '手牌不應被移除');
    });

    suite.test('開關開＋智力 90＋名將現身＋糧夠：放出同兵種虎符，並從手牌移除', () => {
        const ctrl = battle(90);
        ctrl.delegateTallyEnabled = true;
        ctrl.delegateTallyHand = handWithEveryType();
        ctrl.enemyGeneralUnitId = 'foe';
        const outcome = ctrl.tryDelegateDeployAuto();
        assert.isTrue(!!outcome && outcome.ok, '應部署成功');
        assert.isTrue(!!outcome!.unit!.tallyId, '應帶虎符');
        assert.equals(1, ctrl.deployedTallyIds.length, '虎符計次應為 1');
        assert.equals(DEPLOY_SUGGESTION_CANDIDATES.length - 1, ctrl.delegateTallyHand.length, '放出的虎符要從手牌移除');
    });

    suite.test('開關開＋智力 90＋名將未現身：規則說存，改出普通部隊', () => {
        const ctrl = battle(90);
        ctrl.delegateTallyEnabled = true;
        ctrl.delegateTallyHand = handWithEveryType();
        const outcome = ctrl.tryDelegateDeployAuto();
        assert.isTrue(!!outcome && outcome.ok, '應部署成功');
        assert.isFalse(!!outcome!.unit!.tallyId, '不應帶虎符');
        assert.equals(0, ctrl.deployedTallyIds.length);
        assert.equals(DEPLOY_SUGGESTION_CANDIDATES.length, ctrl.delegateTallyHand.length);
    });

    suite.test('開關開＋智力 60（不存）＋糧夠：不論名將是否現身都放出虎符', () => {
        const ctrl = battle(60);
        ctrl.delegateTallyEnabled = true;
        ctrl.delegateTallyHand = handWithEveryType();
        const outcome = ctrl.tryDelegateDeployAuto();
        assert.isTrue(!!outcome && outcome.ok, '應部署成功');
        assert.isTrue(!!outcome!.unit!.tallyId, '應帶虎符');
        assert.equals(1, ctrl.deployedTallyIds.length);
    });

    suite.test('開關開但手牌為空：與關閉相同，不帶虎符', () => {
        const ctrl = battle(60);
        ctrl.delegateTallyEnabled = true;
        const outcome = ctrl.tryDelegateDeployAuto();
        assert.isTrue(!!outcome && outcome.ok, '應部署成功');
        assert.isFalse(!!outcome!.unit!.tallyId, '沒有手牌不應帶虎符');
        assert.equals(0, ctrl.deployedTallyIds.length);
    });

    suite.test('正式場景注入：手牌虎符（有目錄 id）進委任手牌，鄉勇不進，帶來源 ref 與兵種', () => {
        const cards = buildTallyCards(getTallyCardCatalogIds().slice(0, 2));
        const hand = delegateTallyHandOf([...cards, buildMilitiaHandCard('鄉勇')]);
        assert.equals(2, hand.length, '鄉勇不進委任手牌');
        hand.forEach((entry, i) => {
            assert.equals(cards[i].unitType, entry.troopType as unknown as string, '兵種對齊');
            assert.equals(cards[i].tacticId, entry.ref.templateId, '目錄 id 對齊');
            assert.equals(cards[i].unitName, entry.name, '名稱對齊');
        });
    });

    suite.test('正式場景注入後開關仍預設關：不放虎符，手牌保留', () => {
        const ctrl = battle(90);
        ctrl.enemyGeneralUnitId = 'foe';
        ctrl.delegateTallyHand = delegateTallyHandOf(buildTallyCards(getTallyCardCatalogIds().slice(0, 2)));
        const before = ctrl.delegateTallyHand.length;
        const outcome = ctrl.tryDelegateDeployAuto();
        assert.isTrue(!!outcome && outcome.ok, '應部署成功');
        assert.isFalse(!!outcome!.unit!.tallyId, '開關關不帶虎符');
        assert.equals(before, ctrl.delegateTallyHand.length, '手牌不應被移除');
    });

    return suite;
}
