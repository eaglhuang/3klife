// @spec-source → PROG-2-10557（部署額度用完自動結束回合：短提示＋結束回合鈕暫時灰化）
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { AUTO_END_TURN_HINT_KEY, TUTORIAL_AUTO_ADVANCE_KEY, pickAutoEndHint, duelButtonLabel, isEndTurnLocked, shouldShowAutoEndTurnHint } from '../assets/scripts/battle/shared/AutoEndTurnHint';
import { readFileSync } from 'fs';
import { join } from 'path';
// Cocos view 模組使用 CLI register-cc-test-stub
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');

class FakeClock {
    public now = 0;
    private queue: Array<{ at: number; fn: () => void }> = [];
    public readonly scene = { isValid: true, scheduleOnce: (fn: () => void, delay = 0) => { this.queue.push({ at: this.now + delay, fn }); } };
    public advance(seconds: number): void {
        const end = this.now + seconds;
        for (;;) {
            this.queue.sort((a, b) => a.at - b.at);
            const next = this.queue[0];
            if (!next || next.at > end) break;
            this.queue.shift();
            this.now = next.at;
            next.fn();
        }
        this.now = end;
    }
}

interface Rig { ctrl: any; ctx: any; clock: FakeClock; flow: any; toasts: Array<{ msg: string; opts: any }>; locks: boolean[]; turn: () => number }

function setup(opts: { reached: boolean; delegate: boolean }): Rig {
    services().initialize();
    const ctrl: any = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 100000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    ctrl.getPlayerDeployProgress = () => ({ used: 2, limit: 2, reached: opts.reached });
    ctrl.isDelegateEnabled = () => opts.delegate;
    // 結束回合閘門要求場上有存活我方單位（否則只提示請先部署）
    ctrl.state.units.set('qa-p1', { id: 'qa-p1', faction: Faction.Player, currentHp: 10 });
    const toasts: Array<{ msg: string; opts: any }> = [];
    const locks: boolean[] = [];
    const clock = new FakeClock();
    const ctx: any = {
        ctrl, isAdvancingTurn: false, isDuelPanelActive: false, isDrainingCombatVisual: false,
        deployRuntime: { showToast: (msg: string, _sec?: number, o?: any) => { toasts.push({ msg, opts: o }); } },
        battleScenePanel: { setEndTurnLocked: (v: boolean) => { locks.push(v); } },
    };
    const bridge = {
        isAutoPlayActive: false,
        refreshBattleViews() {}, hideEnemyThinkingPanel() {}, showEnemyThinkingPanel() {}, playTurnBanner() {},
        resolveDuelPresentation: async () => 'ongoing',
    };
    const flow = new TurnFlowManager(ctx, clock.scene as any, bridge as any);
    return { ctrl, ctx, clock, flow, toasts, locks, turn: () => services().battle.getSnapshot().turn };
}

export function createAutoEndTurnHintSuite(): TestSuite {
    const suite = new TestSuite('AutoEndTurnHint (部署用完自動結束回合提示與按鈕鎖定 PROG-2-10557)');

    suite.test('純邏輯：額度用完且非委任才提示；排程中或自動推進中才鎖鈕', () => {
        assert.isTrue(shouldShowAutoEndTurnHint(true, false));
        assert.isFalse(shouldShowAutoEndTurnHint(true, true), '委任路徑不提示');
        assert.isFalse(shouldShowAutoEndTurnHint(false, false), '還有額度不提示');
        assert.isTrue(isEndTurnLocked({ autoEndPending: true, autoAdvancing: false }));
        assert.isTrue(isEndTurnLocked({ autoEndPending: false, autoAdvancing: true }));
        assert.isFalse(isEndTurnLocked({ autoEndPending: false, autoAdvancing: false }));
    });

    suite.test('敵方回合行動中（advancing）結束回合鈕也要鎖；未傳入視為不鎖', () => {
        assert.isTrue(isEndTurnLocked({ autoEndPending: false, autoAdvancing: false, advancing: true }));
        assert.isFalse(isEndTurnLocked({ autoEndPending: false, autoAdvancing: false, advancing: false }));
        assert.isFalse(isEndTurnLocked({ autoEndPending: false, autoAdvancing: false }));
    });

    suite.test('額度用完：置中 i18n 提示，結束回合鈕立刻鎖定', () => {
        const { flow, toasts, locks } = setup({ reached: true, delegate: false });
        flow.onPlayerDeployed();
        assert.equals(1, toasts.length);
        assert.equals(services().i18n.t(AUTO_END_TURN_HINT_KEY), toasts[0].msg);
        assert.equals('center', toasts[0].opts?.placement);
        assert.equals(true, locks[locks.length - 1]);
    });

    suite.test('自動推進期間手動點結束回合被擋（只推一回合），推進完恢復可點', () => {
        const { ctx, clock, flow, locks, turn } = setup({ reached: true, delegate: false });
        const before = turn();
        flow.onPlayerDeployed();
        flow.onEndTurn(); // 排程等待中點擊：擋下
        assert.equals(before, turn(), '排程期間點擊不推進');
        clock.advance(1); // 0.8 秒後自動結束回合
        assert.isTrue(ctx.isAdvancingTurn || turn() > before, '自動推進已開始');
        assert.equals(true, locks[locks.length - 1], '推進中維持灰化');
        flow.onEndTurn(); // 推進中再點：isAdvancingTurn 擋下
        clock.advance(60);
        assert.isFalse(ctx.isAdvancingTurn, '推進完成');
        assert.equals(before + 1, turn(), '只多跳一回合（1→2，不是 1→3）');
        assert.equals(false, locks[locks.length - 1], '推進完恢復可點');
        flow.onEndTurn();
        clock.advance(60);
        assert.equals(before + 2, turn(), '恢復後玩家再按才是下一回合');
    });

    suite.test('還有部署額度：不提示、不鎖鈕、不自動推進', () => {
        const { clock, flow, toasts, locks, turn } = setup({ reached: false, delegate: false });
        const before = turn();
        flow.onPlayerDeployed();
        clock.advance(30);
        assert.equals(0, toasts.filter(t => t.opts?.placement === 'center').length);
        assert.equals(0, locks.length);
        assert.equals(before, turn());
    });

    suite.test('委任開啟：行為不變（無提示、不鎖鈕，仍自動推進）', () => {
        const { clock, flow, toasts, locks, turn } = setup({ reached: true, delegate: true });
        const before = turn();
        flow.onPlayerDeployed();
        assert.equals(0, toasts.filter(t => t.msg === services().i18n.t(AUTO_END_TURN_HINT_KEY)).length);
        clock.advance(60);
        assert.equals(0, locks.filter(v => v).length, '從未鎖定');
        assert.isTrue(turn() > before, '仍自動推進');
    });

    suite.test('出陣鈕文字：未鎖定顯示出陣；鎖定時只給單行鎖定文字（不含換行，PROG-2-10828）', () => {
        assert.equals('出陣', duelButtonLabel('出陣', false, '', '鎖定'));
        assert.equals('鎖定', duelButtonLabel('出陣', true, '', '鎖定'));
        assert.equals('已出陣', duelButtonLabel('出陣', true, '已出陣', '鎖定'));
        assert.isFalse(duelButtonLabel('出陣', true, '', '鎖定').includes('\n'), '鎖定時不得換行');
    });

    suite.test('四語系都有提示字串，且接線在 TurnFlowManager／按鈕元件', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const json = JSON.parse(readFileSync(join(__dirname, `../assets/resources/i18n/${lang}.json`), 'utf8'));
            assert.isTrue(typeof json[AUTO_END_TURN_HINT_KEY] === 'string' && json[AUTO_END_TURN_HINT_KEY].length > 0, `${lang} 缺 ${AUTO_END_TURN_HINT_KEY}`);
        }
        const flowSrc = readFileSync(join(__dirname, '../assets/scripts/battle/views/TurnFlowManager.ts'), 'utf8');
        assert.contains(flowSrc, 'setEndTurnLocked');
        assert.contains(flowSrc, 'pickAutoEndHint');
        assert.contains(flowSrc, '{ placement: hint.placement, transient: true }');
        const toastSrc = readFileSync(join(__dirname, '../assets/scripts/ui/components/ToastMessageComposite.ts'), 'utf8');
        assert.contains(toastSrc, 'filter((t) => !t.transient)');
        assert.contains(toastSrc, 'if (toast.transient && (this._holdTimer');
        const compSrc = readFileSync(join(__dirname, '../assets/scripts/ui/components/ActionCommandComposite.ts'), 'utf8');
        assert.contains(compSrc, 'public setEndTurnLocked');
    });

    suite.test('新手首戰第一次自動推進：頂部說明一次，之後與一般戰鬥都用置中短提示；說明鍵四語系齊全', () => {
        const first = pickAutoEndHint(true, false);
        assert.equals(TUTORIAL_AUTO_ADVANCE_KEY, first.key);
        assert.equals('top', first.placement);
        assert.isTrue(first.markExplained);
        const again = pickAutoEndHint(true, true);
        assert.equals(AUTO_END_TURN_HINT_KEY, again.key);
        assert.equals('center', again.placement);
        assert.isFalse(again.markExplained);
        const normal = pickAutoEndHint(false, false);
        assert.equals(AUTO_END_TURN_HINT_KEY, normal.key);
        assert.equals('center', normal.placement);
        assert.isFalse(normal.markExplained);
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const json = JSON.parse(readFileSync(join(__dirname, `../assets/resources/i18n/${lang}.json`), 'utf8'));
            assert.isTrue(typeof json[TUTORIAL_AUTO_ADVANCE_KEY] === 'string' && json[TUTORIAL_AUTO_ADVANCE_KEY].length > 0, `${lang} 缺 ${TUTORIAL_AUTO_ADVANCE_KEY}`);
        }
    });

    return suite;
}
