/**
 * EnemyIntentForecast.test.ts — 敵方下一手預告（PROG-2-11205）
 *
 * 分段準度、研判文字，以及「我方回合開始定案、敵方回合照案出兵」接進真實回合流程。
 */
import { EVENT_NAMES, Faction, GAME_CONFIG, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { EnemyAI } from '../assets/scripts/battle/controllers/EnemyAI';
import { BattleState } from '../assets/scripts/battle/models/BattleState';
import {
    DEFAULT_ENEMY_INTENT_CONFIG,
    enemyIntentText,
    forecastEnemyLanes,
    parseEnemyIntentConfig,
    pickEnemyIntentAdvisor,
    resolveEnemyIntentBand,
} from '../assets/scripts/battle/shared/EnemyIntentForecast';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { TestSuite, assert } from './TestRunner';

const ALL_LANES = [0, 1, 2, 3, 4];

function forecast(advisorInt: number, turn: number, plannedLanes: number[] = [3]) {
    return forecastEnemyLanes({ plannedLanes, candidateLanes: ALL_LANES, advisorInt, turn, salt: 'e' });
}

function hitCount(advisorInt: number): number {
    let hits = 0;
    for (let turn = 1; turn <= 1000; turn++) if (forecast(advisorInt, turn).lanes[0] === 3) hits++;
    return hits;
}

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 100, str: 60, int: 90, lea: 90,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [],
    });
}

type Payload = { turn: number; lanes: number[] } | null;

function battle(tutorial = false): { ctrl: BattleController; events: Payload[]; off: () => void } {
    services().initialize();
    services().session.setRandomSource(() => 0.4);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    ctrl.tutorialBattle = tutorial;
    const events: Payload[] = [];
    const off = services().event.on(EVENT_NAMES.EnemyDeployPlanned, (data: Payload) => { events.push(data); });
    return { ctrl, events, off };
}

function enemyLanes(ctrl: BattleController): number[] {
    return Array.from(ctrl.state.units.values()).filter((u) => u.faction === Faction.Enemy).map((u) => u.lane).sort();
}

export function createEnemyIntentForecastSuite(): TestSuite {
    const suite = new TestSuite('EnemyIntentForecast');

    suite.test('智力分段：49 看不透、50／70／90 各進一階', () => {
        assert.equals(resolveEnemyIntentBand(49), 'blind');
        assert.equals(resolveEnemyIntentBand(50), 'basic');
        assert.equals(resolveEnemyIntentBand(70), 'advanced');
        assert.equals(resolveEnemyIntentBand(90), 'master');
        assert.equals(forecast(30, 1).lanes.length, 0);
    });

    suite.test('智力越高越準，90 以上全準；同一回合重算結果相同', () => {
        const basic = hitCount(50);
        const advanced = hitCount(70);
        assert.isTrue(basic > 450 && basic < 650, `basic ${basic}`);
        assert.isTrue(advanced > 730 && advanced < 870, `advanced ${advanced}`);
        assert.equals(hitCount(95), 1000);
        assert.equals(forecast(50, 7).lanes.join(), forecast(50, 7).lanes.join());
    });

    suite.test('多路預告不重複；按兵不動時高智力回報無增兵', () => {
        for (let turn = 1; turn <= 200; turn++) {
            const lanes = forecast(50, turn, [1, 2, 4]).lanes;
            assert.equals(new Set(lanes).size, 3);
        }
        assert.equals(forecast(95, 1, []).lanes.length, 0);
    });

    suite.test('取智力高者研判；設定缺欄退回預設', () => {
        const picked = pickEnemyIntentAdvisor([{ name: '主將', int: 60 }, null, { name: '參謀', int: 80 }]);
        assert.equals(picked?.name, '參謀');
        const config = parseEnemyIntentConfig({ basic: { minInt: 40 } });
        assert.equals(config.basic.minInt, 40);
        assert.equals(config.basic.accuracy, DEFAULT_ENEMY_INTENT_CONFIG.basic.accuracy);
        assert.equals(enemyIntentText({ band: 'basic', lanes: [3] }, '軍師'), '軍師：敵軍下回合可能走第 4 路（只是猜測）');
    });

    suite.test('定案後敵方回合照案出兵，收尾自動定案下一回合', () => {
        const { ctrl, events, off } = battle();
        const planned = ctrl.planEnemyDeploy()!.map((d) => d.lane).sort();
        assert.isTrue(planned.length > 0);
        assert.equals(ctrl.planEnemyDeploy()!.map((d) => d.lane).sort().join(), planned.join());
        ctrl.resolvePlayerTurn();
        ctrl.resolveEnemyTurn();
        assert.equals(enemyLanes(ctrl).join(), planned.join());
        assert.equals(events[events.length - 1], null);
        ctrl.finalizeEnemyTurn();
        assert.equals(events[events.length - 1]?.turn, 2);
        off();
    });

    suite.test('定案的部署格被占時改派別路，不少出兵', () => {
        services().initialize();
        const state = new BattleState();
        state.reset(general('p', Faction.Player), general('e', Faction.Enemy));
        const depth = GAME_CONFIG.GRID_DEPTH - 1;
        state.getCell(2, depth)!.occupantId = 'blocker';
        const settled = new EnemyAI(() => 0).settleDeploy(state, [{ type: TroopType.Infantry, lane: 2 }], 1000, 1);
        assert.equals(settled.length, 1);
        assert.isTrue(settled[0].lane !== 2);
    });

    suite.test('教學戰不預先定案', () => {
        const { ctrl, events, off } = battle(true);
        assert.equals(ctrl.planEnemyDeploy(), null);
        assert.equals(events.length, 0);
        off();
    });

    return suite;
}
