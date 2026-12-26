/** 基本兵種出兵成本＋統率士氣（1227-b）：旗標關與原本相同、旗標開的數值、教學戰不套、代打留出兵口 */
import { buildMilitiaHandCard, tallyDeployRefOf } from '../assets/scripts/core/config/TallyCardCatalog';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { parseDelegateSortieConfig } from '../assets/scripts/core/systems/DelegateTactics';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { getDeployCost } from '../assets/scripts/core/systems/SortieDeploy';
import { getFieldDeployFoodCost } from '../assets/scripts/core/systems/SortieDeploy';
import { leadMoraleFloor, leadStatMultiplier, scaleByLead, setMatchDeployCost, BASIC_COST, BASIC_COST_PRESETS, BASIC_UNIT_TROOP_COST } from '../assets/scripts/core/systems/BasicTroopRules';
import { TestSuite, assert } from './TestRunner';

const ON = { deployCost: true, leadStats: true };
const general = (id: string, faction: Faction, lea: number, str: number, int: number): GeneralUnit =>
    new GeneralUnit({ id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 0, lea, str, int, skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics' });

function battle(flags: typeof ON | null, opts: { tutorial?: boolean } = {}): BattleController {
    services().initialize();
    services().session.setRandomSource(() => 0);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player, 90, 90, 90), general('e', Faction.Enemy, 50, 60, 95));
    if (flags) ctrl.applyBasicTroopRules(flags);
    if (opts.tutorial) ctrl.tutorialBattle = true;
    ctrl.configureSortie({ commandCapacity: 9000, cityTroops: 9000, stageSortieCap: 9000, food: 1000 });
    return ctrl;
}
const sortieOf = (ctrl: BattleController): any => (ctrl as any).sortie;
const spawn = (ctrl: BattleController, faction: Faction, lane: number, militia = false): any =>
    (ctrl as any).unitSpawner.spawnUnit(TroopType.Infantry, faction, lane, faction === Faction.Player ? 0 : 7, undefined, { militia });
/** 部署一隊，回傳扣掉的 [兵, 糧] */
function paid(ctrl: BattleController, lane: number, militia = false): [number, number] {
    const before = sortieOf(ctrl);
    assert.isTrue(ctrl.tryDeployTroop(TroopType.Infantry, lane, undefined, { militia }).ok);
    return [before.poolCurrent - sortieOf(ctrl).poolCurrent, before.food - sortieOf(ctrl).food];
}

export function createBasicTroopRulesSuite(): TestSuite {
    const suite = new TestSuite('基本兵種出兵成本與統率士氣');

    suite.test('沒套或兩旗標都關：成本、上限、小兵數值與原本相同', () => {
        for (const flags of [null, { deployCost: false, leadStats: false }]) {
            const ctrl = battle(flags);
            assert.equals(3, ctrl.playerDeployLimitPerTurn);
            assert.equals('500,10', paid(ctrl, 0).join());
            assert.equals('300,5', paid(ctrl, 1, true).join());
            const unit = spawn(ctrl, Faction.Enemy, 2);
            assert.equals('120,35,25,0', [unit.maxHp, unit.attack, unit.defense, unit.moraleFloor ?? 0].join());
        }
    });

    suite.test('出兵成本：步兵照兵種表、糧 4、鄉勇 1/1、每回合 5 支；不動統率士氣', () => {
        const ctrl = battle({ deployCost: true, leadStats: false });
        assert.equals(5, ctrl.playerDeployLimitPerTurn);
        assert.equals(`${BASIC_UNIT_TROOP_COST.INFANTRY},4`, paid(ctrl, 0).join());
        assert.equals('1,1', paid(ctrl, 1, true).join());
        assert.equals(120, spawn(ctrl, Faction.Enemy, 2).maxHp);
        assert.equals(14, getDeployCost({ troopType: 'engineer' }, true).foodCost);
        assert.equals(BASIC_UNIT_TROOP_COST.SIEGE, getDeployCost({ troopType: 'engineer' }, true).troopCost);
    });

    suite.test('虎符部隊的兵、糧都不改；不帶虎符的普通兵才吃新價', () => {
        assert.equals('1200,10', Object.values(getDeployCost({ troopType: 'infantry', tallyTier: 'R' }, true)).slice(0, 2).join());
        assert.equals(`${BASIC_UNIT_TROOP_COST.INFANTRY},4`, Object.values(getDeployCost({ troopType: 'infantry' }, true)).slice(0, 2).join());
        setMatchDeployCost(true);
        assert.equals('10,4,1', [getFieldDeployFoodCost('infantry'), getFieldDeployFoodCost('infantry', false, true), getFieldDeployFoodCost('infantry', true)].join());
        setMatchDeployCost(null);
    });

    suite.test('統率士氣：敵我同一條，倍率夾 0.85～1.15，武智給士氣下限；不動成本', () => {
        assert.equals('1,1.1,0.9,1.15,0.85', [70, 90, 50, 120, 10].map((v) => Math.round(leadStatMultiplier(v) * 100) / 100).join());
        assert.equals('0,10,20', [leadMoraleFloor(87, 88), leadMoraleFloor(88, 0), leadMoraleFloor(90, 90)].join());
        const ctrl = battle({ deployCost: false, leadStats: true });
        const mine = spawn(ctrl, Faction.Player, 0);
        const theirs = spawn(ctrl, Faction.Enemy, 2);
        assert.equals('132,39,28,20', [mine.maxHp, mine.attack, mine.defense, mine.moraleFloor].join());
        assert.equals('108,32,23,10', [theirs.maxHp, theirs.attack, theirs.defense, theirs.moraleFloor].join());
        assert.equals(132, mine.currentHp);
        assert.equals(3, ctrl.playerDeployLimitPerTurn);
        assert.equals('500,10', paid(ctrl, 1).join());
    });

    suite.test('教學戰兩項都不套；下一場 initBattle 清回全關', () => {
        const tutorial = battle(ON, { tutorial: true });
        assert.equals(2, tutorial.playerDeployLimitPerTurn);
        assert.equals('500,10', paid(tutorial, 0).join());
        assert.equals(120, spawn(tutorial, Faction.Enemy, 2).maxHp);
        const ctrl = battle(ON);
        ctrl.initBattle(general('p', Faction.Player, 90, 90, 90), general('e', Faction.Enemy, 90, 90, 90));
        assert.equals(3, ctrl.playerDeployLimitPerTurn);
        assert.equals(120, spawn(ctrl, Faction.Enemy, 2).maxHp);
    });

    suite.test('代打：主將還沒出陣就留一個出兵口；旗標關照舊', () => {
        const run = (flags: typeof ON | null, filled: number): number => {
            const ctrl = battle(flags);
            ctrl.enableDelegateFromGeneral();
            for (let lane = 0; lane < filled; lane += 1) spawn(ctrl, Faction.Player, lane);
            const before = ctrl.state.units.size;
            (ctrl as any).delegateSortieConfig = { enabled: true, troopLossRatio: 2, losingRatio: 0, minHpRatio: 2 };
            (ctrl as any).tryDelegateGeneralSortie = () => null;
            ctrl.runPlayerDelegateDeployPhase();
            return ctrl.state.units.size - before;
        };
        assert.equals(4, run(ON, 0), '五路全空：上限 5，只派 4');
        assert.equals(1, run(ON, 3), '剩兩個口只派 1');
        assert.equals(0, run(ON, 4), '剩一個口不派');
        assert.equals(1, run(null, 4), '旗標關：剩一個口照派');
        setMatchDeployCost(null);
    });

    suite.test('代打：主將血量不到出陣門檻就不留口', () => {
        const ctrl = battle(ON);
        ctrl.enableDelegateFromGeneral();
        const keep = (): boolean => (ctrl as any).mustKeepGeneralLane();
        for (let lane = 0; lane < 4; lane += 1) spawn(ctrl, Faction.Player, lane);
        assert.isTrue(keep());
        const g = ctrl.state.playerGeneral!;
        g.currentHp = Math.floor(g.maxHp * 0.4);
        assert.isFalse(keep());
        setMatchDeployCost(null);
    });

    suite.test('甲／丁兩組數值；新成本開著時代打用 BASIC_COST 的門檻，舊制仍讀 json', () => {
        assert.equals('1.4,0.35,0.5|2,0.5,0.6', [BASIC_COST_PRESETS.jia, BASIC_COST_PRESETS.ding].map((p) => [p.troopCostScale, p.losingShareRate, p.clashAttritionRate].join()).join('|'));
        assert.equals(200 * BASIC_COST.troopCostScale, BASIC_UNIT_TROOP_COST.INFANTRY);
        const json = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../assets/resources/data/delegate-sortie.json'), 'utf8'));
        assert.equals('0.35,0.5', [parseDelegateSortieConfig(json).losingShareRate, parseDelegateSortieConfig(json).clashAttritionRate].join());
        const used = (flags: typeof ON | null): number => {
            const ctrl = battle(flags);
            ctrl.enableDelegateFromGeneral();
            // 我方 2 隊、敵方 3 隊：佔比 0.40～0.45，舊制門檻 0.35 不出陣，丁案 0.50 出陣
            for (const lane of [0, 1]) spawn(ctrl, Faction.Player, lane);
            for (const lane of [2, 3, 4]) spawn(ctrl, Faction.Enemy, lane);
            const own = (ctrl as any).sampleTroopHp(Faction.Player), foe = (ctrl as any).sampleTroopHp(Faction.Enemy);
            const share = own.current / (own.current + foe.current);
            assert.isTrue(share > 0.35 && share <= 0.5, `share ${share}`);
            return (ctrl as any).tryDelegateGeneralSortie() ? 1 : 0;
        };
        assert.equals(`${BASIC_COST.losingShareRate >= 0.5 ? 1 : 0},0`, [used(ON), used(null)].join());
        setMatchDeployCost(null);
    });

    suite.test('畫面顯示的成本跟著本場實際扣的那一套（教學戰顯示舊價）', () => {
        battle(ON);
        assert.equals(1, getFieldDeployFoodCost('infantry', true));
        battle(ON, { tutorial: true });
        assert.equals(5, getFieldDeployFoodCost('infantry', true));
        setMatchDeployCost(null);
    });

    suite.test('整數倍率與乘小數後四捨五入一致', () => {
        for (let lea = 1; lea <= 150; lea += 1) {
            for (const v of [15, 35, 80, 120, 150]) assert.isTrue(Math.abs(scaleByLead(v, lea) - v * leadStatMultiplier(lea)) <= 0.5 + 1e-9, `${v}@${lea}`);
        }
    });

    suite.test('鄉勇常駐卡：成本 1 兵 1 糧、步兵圖、有出征帳本且新成本開著才給', () => {
        const ctrl = battle(ON);
        assert.isTrue(ctrl.hasMilitiaCard);
        const card = buildMilitiaHandCard('鄉勇');
        assert.equals('infantry,true,1,14,10,120', [card.unitType, card.militia, card.cost, card.atk, card.def, card.hp].join());
        assert.contains(card.artResource ?? '', 'infantry');
        assert.equals(null, tallyDeployRefOf(card));
        assert.isFalse(battle({ deployCost: false, leadStats: true }).hasMilitiaCard);
        assert.isFalse(battle(ON, { tutorial: true }).hasMilitiaCard);
        assert.isFalse(battle(null).hasMilitiaCard);
        setMatchDeployCost(null);
    });

    suite.test('鄉勇卡接線：兩個開戰入口加進手牌、狀態列有自己的費用、出陣帶 militia', () => {
        const fs = require('fs') as typeof import('fs');
        const read = (p: string): string => fs.readFileSync(require('path').join(__dirname, '../assets/scripts', p), 'utf8');
        for (const f of ['battle/views/BattleScene.ts', 'battle/views/BattleSceneFlow.ts']) assert.isTrue(read(f).includes("hasMilitiaCard) handLoadout.cards.push(buildMilitiaHandCard("), f);
        assert.isTrue(read('battle/views/BattleUIBridge.ts').includes('status.militia = describeDeployShortfall('));
        assert.isTrue(read('ui/components/TigerTallyComposite.ts').includes('if (data.militia) return this._deployStatus.militia ?? null;'));
        assert.isTrue(read('ui/components/DeployComposite.ts').includes('if (this.selectedMilitia) return { militia: true };'));
    });

    suite.test('主將快覽：統率加成與士氣下限；沒開就沒有', () => {
        assert.equals('10,20', Object.values(battle(ON).playerLeadBonus!).join());
        assert.equals(null, battle({ deployCost: true, leadStats: false }).playerLeadBonus);
        assert.equals(null, battle(ON, { tutorial: true }).playerLeadBonus);
        setMatchDeployCost(null);
        const bridge: string = require('fs').readFileSync(require('path').join(__dirname, '../assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(bridge.includes('buffs: [...this._leadBonusLabels(), ...this._generalBuffLabels('));
    });

    suite.test('正式開戰接線', () => {
        const fs = require('fs') as typeof import('fs');
        for (const file of ['BattleScene.ts', 'BattleSceneFlow.ts']) {
            const src: string = fs.readFileSync(require('path').join(__dirname, '../assets/scripts/battle/views', file), 'utf8');
            const at = src.indexOf('applyBasicTroopRules()');
            assert.isTrue(at > src.indexOf('initBattle(') && at < src.indexOf('applyEnemyInitialDeployment('), file);
        }
    });
    return suite;
}
