/**
 * 勝敗演出（敵將遺言、首敗援兵）中按撤退或離場：結算只做一次，不提早開窗，離場後不再動作。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
const { Node } = require('cc');
const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');
const noop = () => undefined;
const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };

function setup() {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    const ctx = createBattleSceneContext(); ctx.ctrl = ctrl;
    const shown: string[] = [];
    const settled: string[] = [];
    const resultNode = new Node('Result');
    resultNode.active = false;
    ctx.resultPopup = { node: resultNode, showResult: (result: string) => { shown.push(result); } };
    const bridge = new BattleUIBridge(ctx, {});
    bridge['_settleRosterBattle'] = (result: string) => { settled.push(result); return []; };
    bridge.refreshBattleViews = noop;
    // 可手動結束的遺言演出：dispose 等同跳過，會 resolve
    bridge['_playEnemyLastWords'] = () => new Promise<void>((resolve) => {
        bridge['_lastWordsStage'] = { dispose: () => { bridge['_lastWordsStage'] = null; resolve(); } };
    });
    bridge.subscribeEvents({ onEndTurn: noop, onPlayerDeployed: noop, onTactics: noop, onGeneralDuelRequest: noop, onReplay: noop, onBack: noop });
    return { bridge, ctrl, shown, settled };
}

export function createBattleEarlySettleSuite(): TestSuite {
    const suite = new TestSuite('BattleEarlySettle 演出中撤退與離場只結算一次');

    suite.test('敵將遺言中按撤退：先結算再開窗，各一次', async () => {
        const { bridge, ctrl, shown, settled } = setup();
        const seq: string[] = [];
        const push = shown.push.bind(shown);
        shown.push = (...v: string[]) => { seq.push(`show:${settled.length}`); return push(...v); };
        ctrl.retreatBattle(); await flush();
        assert.equals(0, settled.length, '演出中不可先結算');
        bridge['_onRetreatRequested'](); await flush();
        assert.equals('enemy-win', settled.join(','));
        assert.equals('show:1', seq.join(','), '開窗時結算必須已寫回');
        bridge.unsubscribeEvents(); await flush();
        assert.equals(1, settled.length); assert.equals(1, shown.length);
    });

    suite.test('敵將遺言中離場：當場結算一次，之後不開窗、不留計時器', async () => {
        const { bridge, ctrl, shown, settled } = setup();
        ctrl.retreatBattle(); await flush();
        bridge.unsubscribeEvents();
        assert.equals('enemy-win', settled.join(','), '離場不可弄丟結算');
        await flush();
        assert.equals(1, settled.length); assert.equals(0, shown.length);
        assert.isTrue(bridge['_resultBeatTimer'] === null, '離場後不可再排結算計時器');
        bridge.unsubscribeEvents();
        assert.equals(1, settled.length, '重複離場不可再結算');
    });

    suite.test('首敗援兵演出中按撤退：快轉演出，照援兵改判結算一次', async () => {
        const { bridge, shown, settled } = setup();
        bridge.ctx.ctrl.state.battleEndAnnounced = true;
        bridge['_playEnemyLastWords'] = async () => undefined;
        bridge['_beginFirstDefeatReinforcement'] = () => new Promise((resolve) => {
            bridge['_reinforceOverlay'] = { skip: () => { bridge['_reinforceOverlay'] = null; resolve({ title: 't', summary: 's', causeHeading: 'c', causes: [] }); }, destroy: noop };
        });
        bridge['_onBattleEnded']({ result: 'enemy-win' }); await flush();
        bridge['_onRetreatRequested']();
        assert.equals(0, shown.length, '不可用戰敗直接開窗');
        await flush();
        assert.equals('player-win', settled.join(','));
        bridge.unsubscribeEvents();
        assert.equals(1, settled.length);
    });

    suite.test('首敗援兵演出中離場：照援兵改判的勝利結算一次', async () => {
        const { bridge, shown, settled } = setup();
        bridge['_beginFirstDefeatReinforcement'] = () => new Promise((resolve) => {
            bridge['_reinforceOverlay'] = { skip: () => resolve({ title: 't', summary: 's', causeHeading: 'c', causes: [] }), destroy: noop };
        });
        bridge['_onBattleEnded']({ result: 'enemy-win' }); await flush();
        bridge.unsubscribeEvents(); await flush();
        assert.equals('player-win', settled.join(','));
        assert.equals(0, shown.length);
    });

    return suite;
}
