// @spec-source → PROG-2-11383（結束回合連按無反應：推進中／單挑中手動按下要有回饋，手動提示只在真的推進時顯示）
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
// Cocos view 模組使用 CLI register-cc-test-stub
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');

const BUSY_KEY = 'ui.battle.end_turn.busy';
const DUEL_KEY = 'ui.battle.end_turn.duel_pending';
const MANUAL_KEY = 'ui.battle.end_turn.manual';

class FakeScene {
    public readonly isValid = true;
    public scheduleOnce(_fn: () => void, _delay = 0): void { /* 本測試不推進時間軸 */ }
}

interface Rig { ctrl: any; ctx: any; flow: any; toasts: string[]; resolveCalls: () => number }

function setup(): Rig {
    services().initialize();
    const ctrl: any = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 100000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    ctrl.getPlayerDeployProgress = () => ({ used: 1, limit: 3, reached: false });
    ctrl.isDelegateEnabled = () => false;
    ctrl.state.units.set('qa-p1', { id: 'qa-p1', faction: Faction.Player, currentHp: 10 });
    let resolveCount = 0;
    ctrl.resolvePlayerTurn = () => { resolveCount += 1; return 'ongoing'; };
    const toasts: string[] = [];
    const ctx: any = {
        ctrl, isAdvancingTurn: false, isDuelPanelActive: false, isDrainingCombatVisual: false,
        deployRuntime: { showToast: (msg: string) => { toasts.push(msg); } },
        battleScenePanel: { setEndTurnLocked: (_v: boolean) => { /* 不檢查鎖定 */ } },
    };
    const bridge = {
        isAutoPlayActive: false,
        refreshBattleViews() {}, hideEnemyThinkingPanel() {}, showEnemyThinkingPanel() {}, playTurnBanner() {},
        resolveDuelPresentation: async () => 'ongoing',
    };
    const flow = new TurnFlowManager(ctx, new FakeScene() as any, bridge as any);
    return { ctrl, ctx, flow, toasts, resolveCalls: () => resolveCount };
}

export function createEndTurnManualFeedbackSuite(): TestSuite {
    const suite = new TestSuite('EndTurnManualFeedback (結束回合手動按下回饋 PROG-2-11383)');

    suite.test('敵方回合推進中手動按下：不重入推進，給 busy 提示', () => {
        const { ctx, flow, toasts, resolveCalls } = setup();
        ctx.isAdvancingTurn = true;
        flow.onManualEndTurn();
        assert.equals(0, resolveCalls(), '推進中不重入結算');
        assert.equals(1, toasts.length);
        assert.equals(services().i18n.t(BUSY_KEY), toasts[0]);
    });

    suite.test('單挑面板開著手動按下：不推進，給 duel_pending 提示', () => {
        const { ctx, flow, toasts, resolveCalls } = setup();
        ctx.isDuelPanelActive = true;
        flow.onManualEndTurn();
        assert.equals(0, resolveCalls(), '單挑中不推進');
        assert.equals(1, toasts.length);
        assert.equals(services().i18n.t(DUEL_KEY), toasts[0]);
    });

    suite.test('正常可推進：真的開始推進才顯示「手動結束回合」，且只推進一次', () => {
        const { ctx, flow, toasts, resolveCalls } = setup();
        flow.onManualEndTurn();
        assert.equals(1, resolveCalls(), '正常按下推進一次');
        assert.equals(true, ctx.isAdvancingTurn, '推進已開始');
        assert.equals(1, toasts.length);
        assert.equals(services().i18n.t(MANUAL_KEY), toasts[0]);
    });

    suite.test('不能推進時（非推進中、非單挑）不顯示「手動結束回合」，也不推進', () => {
        const { ctx, flow, toasts, resolveCalls } = setup();
        ctx.ctrl.canAdvanceBattleTurn = () => false;
        flow.onManualEndTurn();
        assert.equals(0, resolveCalls(), '無法推進不呼叫結算');
        assert.equals(0, toasts.length, '不誤導玩家以為已生效');
    });

    suite.test('自動呼叫 onEndTurn 不給 busy／duel 提示（避免洗版）', () => {
        const { ctx, flow, toasts } = setup();
        ctx.isDuelPanelActive = true;
        flow.onEndTurn();
        assert.equals(0, toasts.length, '自動路徑靜默');
    });

    suite.test('四語系都有 busy／duel_pending／manual 鍵，且日文不與繁中相同', () => {
        const keys = [BUSY_KEY, DUEL_KEY, MANUAL_KEY];
        const load = (loc: string): Record<string, unknown> =>
            JSON.parse(fs.readFileSync(path.resolve(__dirname, `../assets/resources/i18n/${loc}.json`), 'utf8'));
        const zhTW = load('zh-TW');
        const ja = load('ja');
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const data = load(loc);
            for (const k of keys) {
                assert.equals(true, typeof data[k] === 'string' && (data[k] as string).length > 0, `${loc} 缺少 ${k}`);
            }
        }
        for (const k of keys) {
            assert.equals(false, ja[k] === zhTW[k], `ja 的 ${k} 不可與 zh-TW 相同`);
        }
    });

    return suite;
}
