// 單挑代打停頓中玩家接手、轉橫提醒頁按「先不打」
import { TestSuite, assert } from './TestRunner';
import { EngineLikeClock as FakeClock } from './helpers/engineLikeClock';
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');
const { BattleScene } = require('../assets/scripts/battle/views/BattleScene');

function setup(): { flow: any; bridge: any; clock: InstanceType<typeof FakeClock>; taken: string[]; shown: () => number } {
    const clock = new FakeClock();
    const taken: string[] = [];
    let shown = 0;
    const panel = { node: { on() {}, off() {} }, show() { shown += 1; } };
    const ctx: any = {
        ctrl: { takeDuelChoice: (_: number, reply: string) => { taken.push(reply); return null; } },
        duelChallengePanel: panel, isDuelPanelActive: false, isAdvancingTurn: true,
    };
    const bridge = { isAutoPlayActive: true, refreshBattleViews() {} };
    return { flow: new TurnFlowManager(ctx, clock.scene as any, bridge as any), bridge, clock, taken, shown: () => shown };
}
const request = { id: 1, initiator: 'enemy', autoReply: 'duel', winPercent: 70, enemyGeneralName: '敵', playerGeneralName: '我', declineMoraleCost: 5 };

export function createDuelHandoverSuite(): TestSuite {
    const suite = new TestSuite('DuelHandover');

    suite.test('代打沒被關掉：停頓後照代打回覆', () => {
        const { flow, clock, taken, shown } = setup();
        flow._showDuelChallengePanel(request);
        clock.advance(3);
        assert.equals('duel', taken.join());
        assert.equals(0, shown());
    });

    suite.test('停頓期間關掉代打：不回覆，改把單挑視窗給玩家', () => {
        const { flow, bridge, clock, taken, shown } = setup();
        flow._showDuelChallengePanel(request);
        bridge.isAutoPlayActive = false;
        clock.advance(30);
        assert.equals(0, taken.length);
        assert.equals(1, shown());
    });

    suite.test('轉橫提醒頁按「先不打」：回報不要開戰；轉橫則照常開戰', async () => {
        const wait = (BattleScene.prototype as any)._waitForLandscape;
        const fake = (pressBack: boolean): any => ({
            isValid: true,
            _resolveBattleParams: () => ({ encounterId: 'none', entrySource: 'qa' }),
            getCanvasNode: () => null,
            _rotateGate: { blocking: true, waitForLandscape: async (onBack: () => void) => { if (pressBack) onBack(); } },
        });
        const { services } = require('../assets/scripts/core/managers/ServiceLoader');
        services().initialize();
        const original = services().scene.switchScene;
        let switched = 0;
        services().scene.switchScene = () => { switched += 1; };
        try {
            assert.isFalse(await wait.call(fake(true)));
            assert.equals(1, switched);
            assert.isTrue(await wait.call(fake(false)));
        } finally { services().scene.switchScene = original; }
    });

    return suite;
}
