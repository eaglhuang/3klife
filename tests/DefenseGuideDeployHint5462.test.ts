// @spec-source → issue 5462 第 1 點（守城開場黑框疊成一堆：戰功清單預設收合；守城引導卡在時拖兵條與進場 toast 讓位）
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';
import { BattleFeatsDirector } from '../assets/scripts/battle/views/BattleFeatsDirector';
import { parseFeatConfig } from '../assets/scripts/core/systems/BattleFeats';
import { needDeployHintVisible } from '../assets/scripts/battle/shared/EndTurnDeployGate';
import { BattleUIBridge, DEFENSE_GUIDE_SETTLE_TIMEOUT_MS, defenseGuideClock } from '../assets/scripts/battle/views/BattleUIBridge';
import { TurnFlowManager } from '../assets/scripts/battle/views/TurnFlowManager';

const RAW = (): unknown => JSON.parse(readFileSync('assets/resources/data/battle-feats.json', 'utf8'));
const IDLE = { autoPlay: false, battleEnded: false, advancing: false };

function feats() {
    services().initialize();
    const general = { maxHp: 100, currentHp: 100 };
    const ctx = { hud: null, encounterId: 'e5462', ctrl: { playerGeneralUnitId: 'pg', tutorialBattle: false, state: { getGeneral: () => general, siegeDefender: Faction.Player, units: new Map() } } };
    const director = new BattleFeatsDirector(ctx as never, {} as never);
    (director as unknown as { config: unknown }).config = parseFeatConfig(RAW());
    const shown: boolean[] = [];
    (director as unknown as { panel: unknown }).panel = { show: (_l: unknown, _c: unknown, o: boolean) => { shown.push(o); }, hide: () => undefined };
    return { director, shown };
}

export function createDefenseGuideDeployHint5462Suite(): TestSuite {
    const suite = new TestSuite('DefenseGuideDeployHint5462 (守城開場黑框 issue 5462 第 1 點)');

    suite.test('戰功清單開戰時預設收合；玩家點標籤或 QA 掛鉤仍可展開', () => {
        const { director, shown } = feats();
        director.sync();
        assert.isTrue(shown.length > 0, '開戰應出題並顯示標籤');
        assert.isFalse(shown[0], '開戰第一次顯示不得展開清單');
        assert.isTrue(director.qaSetOpen(true));
        assert.isTrue(shown[shown.length - 1], '展開仍要走得通');
    });

    suite.test('戰中事件重畫（達成提示）不會把清單打開', () => {
        const { director, shown } = feats();
        director.sync();
        const handlers = new Map<string, (d: unknown) => void>();
        director.attach((event: string, handler: (d: unknown) => void) => { handlers.set(event, handler); return () => undefined; });
        handlers.get(EVENT_NAMES.UnitDeployed)!({ unitId: 'u1', faction: Faction.Player, type: 'archer' });
        assert.isTrue(shown.length >= 2, '事件後應重畫');
        assert.isTrue(shown.slice(1).every((o) => o === false), '事件重畫都不得展開');
    });

    suite.test('引導卡在：拖兵常駐條不出；卡關掉後出現；沒引導卡照舊', () => {
        const dead = [{ faction: 'player', currentHp: 0 }] as const;
        assert.isFalse(needDeployHintVisible<string>(dead, 'player', { ...IDLE, guideCardUp: true }), '引導卡在時拖兵條不出');
        assert.isTrue(needDeployHintVisible<string>(dead, 'player', { ...IDLE, guideCardUp: false }), '引導卡關掉後拖兵條要出');
        assert.isTrue(needDeployHintVisible<string>(dead, 'player', IDLE), '沒引導卡（舊行為）照出');
        assert.isFalse(needDeployHintVisible<string>([{ faction: 'player', currentHp: 5 }], 'player', { ...IDLE, guideCardUp: false }), '有兵在場不出（不變）');
    });

    suite.test('TurnFlowManager：引導卡在時不下拖兵條；卡關掉後同步出現', () => {
        services().initialize();
        const shownCalls: boolean[] = [];
        const ctx: any = {
            ctrl: { state: { units: new Map(), battleEndAnnounced: false } },
            isAdvancingTurn: false,
            deployRuntime: { setNeedDeployHintVisible: (v: boolean) => { shownCalls.push(v); } },
            battleLogPanel: { append: () => undefined },
        };
        const bridge: any = { isAutoPlayActive: false, isDefenseGuideUp: true };
        const flow: any = new TurnFlowManager(ctx, {} as never, bridge);
        flow._syncNeedDeployHint();
        assert.equals(0, shownCalls.filter((v) => v).length, '引導卡在時不出拖兵條');
        bridge.isDefenseGuideUp = false;
        flow._syncNeedDeployHint();
        assert.equals(true, shownCalls[shownCalls.length - 1], '引導卡關掉後拖兵條出現');
    });

    suite.test('BattleUIBridge：守城引導卡建立後才追蹤開合；卡關掉（含建立失敗回報 false）即放行', () => {
        const bridge: any = Object.create(BattleUIBridge.prototype);
        let changed = 0;
        bridge.onGuideCardChanged = () => { changed += 1; };
        bridge._onGuideCardOpenEvent(true);
        assert.isFalse(bridge.isDefenseGuideUp, '非守城戰不追蹤');
        bridge.markDefenseGuideArmed();
        assert.isTrue(bridge.isDefenseGuideUp, '建立後先視為在畫面上');
        bridge._onGuideCardOpenEvent(false);
        assert.isFalse(bridge.isDefenseGuideUp, '卡關掉後放行');
        assert.isTrue(changed >= 2, '開合變化要通知回合流程重算拖兵條');
    });

    suite.test('守城進場 toast：有引導卡時壓著，卡關掉後補出一次（原 key、原文字、5 秒）', () => {
        const { bridge, toasts } = toastBridge();
        bridge.markDefenseGuideArmed();
        bridge.armDefenseEntryToast('守城文字', 5);
        assert.equals(0, toasts.length, '引導卡在時不出 toast');
        bridge._onGuideCardOpenEvent(false);
        assert.equals(1, toasts.length, '卡關掉後補出');
        assert.equals('守城文字', toasts[0].text);
        assert.equals(5, toasts[0].duration);
    });

    suite.test('守城進場 toast：重開引導卡（部署後改開戰說明）不重出', () => {
        const { bridge, toasts } = toastBridge();
        bridge.markDefenseGuideArmed();
        bridge.armDefenseEntryToast('守城文字', 5);
        bridge._onGuideCardOpenEvent(false);
        bridge._onGuideCardOpenEvent(true);
        bridge._onGuideCardOpenEvent(false);
        assert.equals(1, toasts.length, '一場只出一次');
    });

    suite.test('守城進場 toast：戰鬥已結束後引導卡關掉不出', () => {
        const { bridge, toasts, ctx } = toastBridge();
        bridge.markDefenseGuideArmed();
        bridge.armDefenseEntryToast('守城文字', 5);
        ctx.ctrl.state.battleEndAnnounced = true;
        bridge._onGuideCardOpenEvent(false);
        assert.equals(0, toasts.length, '結束後不出');
    });

    suite.test('守城進場 toast：dispose 後引導卡關掉不出', () => {
        const { bridge, toasts } = toastBridge();
        bridge.markDefenseGuideArmed();
        bridge.armDefenseEntryToast('守城文字', 5);
        bridge.cancelDefenseEntryToast();
        bridge._onGuideCardOpenEvent(false);
        assert.equals(0, toasts.length, 'dispose 後不出');
    });

    suite.test('卡從未開：面板第一次排版一定回報開合（關著也要說），否則拖兵條與進場 toast 永遠被壓住', () => {
        const src = readFileSync('assets/scripts/ui/components/BattleScenePanel.ts', 'utf8');
        assert.isTrue(/private _setTutorialCardOpen\(open: boolean\): void \{[\s\S]*?if \(this\._tutorialCardOpen === open && this\._tutorialCardReported\) return;/.test(src), '第一次回報不得因「沒變」被略過');
        assert.isTrue(/this\._tutorialCardReported = true;\s*services\(\)\.event\.emit\('first-battle-guide-open', open\);/.test(src), '第一次回報照常發事件');
    });

    suite.test('卡建立中（尚無開合結果）：拖兵條與 toast 先壓住，不閃出', () => {
        const { bridge, toasts } = toastBridge();
        bridge.markDefenseGuideArmed();
        bridge.armDefenseEntryToast('守城文字', 5);
        assert.isTrue(bridge.isDefenseGuideUp, '建立中先當作在畫面上');
        assert.equals(0, toasts.length, '建立中 toast 不出');
    });

    suite.test('卡從未開（面板回報關著）：拖兵條放行、toast 補出一次', () => {
        const { bridge, toasts } = toastBridge();
        let changed = 0;
        bridge.onGuideCardChanged = () => { changed += 1; };
        bridge.markDefenseGuideArmed();
        bridge.armDefenseEntryToast('守城文字', 5);
        bridge._onGuideCardOpenEvent(false);
        assert.isFalse(bridge.isDefenseGuideUp, '回報關著即放行');
        assert.equals(1, toasts.length, '進場 toast 補出');
        assert.isTrue(changed >= 2, '要通知回合流程重算拖兵條');
        bridge._onGuideCardOpenEvent(false);
        assert.equals(1, toasts.length, '只出一次');
    });

    suite.test('保底：預設常數 8000 ms', () => {
        assert.equals(8000, DEFENSE_GUIDE_SETTLE_TIMEOUT_MS);
    });

    suite.test('保底：卡永遠建不完，超過時限視為沒有卡：拖兵條放行、進場 toast 補出一次', () => {
        const clock = fakeClock();
        try {
            const { bridge, toasts } = toastBridge();
            let changed = 0;
            bridge.onGuideCardChanged = () => { changed += 1; };
            bridge.markDefenseGuideArmed();
            bridge.armDefenseEntryToast('守城文字', 5);
            clock.advance(DEFENSE_GUIDE_SETTLE_TIMEOUT_MS - 1);
            assert.isTrue(bridge.isDefenseGuideUp, '時限前仍視為卡在畫面上');
            assert.equals(0, toasts.length, '時限前 toast 不出');
            clock.advance(1);
            assert.isFalse(bridge.isDefenseGuideUp, '超時放行拖兵條');
            assert.equals(1, toasts.length, '超時補出進場 toast');
            assert.equals('守城文字', toasts[0].text);
            assert.isTrue(changed >= 2, '超時要通知回合流程重算拖兵條');
            clock.advance(DEFENSE_GUIDE_SETTLE_TIMEOUT_MS * 3);
            assert.equals(1, toasts.length, '只補一次');
        } finally { clock.restore(); }
    });

    suite.test('保底：時限內已定案就取消計時，之後不再有超時動作', () => {
        const clock = fakeClock();
        try {
            const { bridge, toasts } = toastBridge();
            let changed = 0;
            bridge.onGuideCardChanged = () => { changed += 1; };
            bridge.markDefenseGuideArmed();
            bridge.armDefenseEntryToast('守城文字', 5);
            clock.advance(100);
            bridge._onGuideCardOpenEvent(true);
            const before = changed;
            clock.advance(DEFENSE_GUIDE_SETTLE_TIMEOUT_MS * 2);
            assert.isTrue(bridge.isDefenseGuideUp, '定案開著就維持開著');
            assert.equals(before, changed, '定案後計時器不得再動');
            assert.equals(0, toasts.length, '開著時 toast 仍壓著');
            bridge._onGuideCardOpenEvent(false);
            assert.equals(1, toasts.length, '正常關掉照舊補出一次');
        } finally { clock.restore(); }
    });

    suite.test('保底：戰場拆台（dispose）取消計時，超過時限也不出', () => {
        const clock = fakeClock();
        try {
            const { bridge, toasts } = toastBridge();
            bridge.markDefenseGuideArmed();
            bridge.armDefenseEntryToast('守城文字', 5);
            bridge.cancelDefenseEntryToast();
            clock.advance(DEFENSE_GUIDE_SETTLE_TIMEOUT_MS * 2);
            assert.equals(0, toasts.length, 'dispose 後超時不出');
        } finally { clock.restore(); }
    });

    suite.test('保底：戰鬥已結束時超時不出 toast', () => {
        const clock = fakeClock();
        try {
            const { bridge, toasts, ctx } = toastBridge();
            bridge.markDefenseGuideArmed();
            bridge.armDefenseEntryToast('守城文字', 5);
            ctx.ctrl.state.battleEndAnnounced = true;
            clock.advance(DEFENSE_GUIDE_SETTLE_TIMEOUT_MS);
            assert.equals(0, toasts.length, '結束後超時不出');
        } finally { clock.restore(); }
    });

    suite.test('保底：超時後卡才遲到開啟，照一般開合處理，toast 不重出', () => {
        const clock = fakeClock();
        try {
            const { bridge, toasts } = toastBridge();
            bridge.markDefenseGuideArmed();
            bridge.armDefenseEntryToast('守城文字', 5);
            clock.advance(DEFENSE_GUIDE_SETTLE_TIMEOUT_MS);
            assert.equals(1, toasts.length, '超時已補一次');
            bridge._onGuideCardOpenEvent(true);
            assert.isTrue(bridge.isDefenseGuideUp, '遲到開啟後又讓位');
            bridge._onGuideCardOpenEvent(false);
            assert.isFalse(bridge.isDefenseGuideUp, '遲到關閉後放行');
            assert.equals(1, toasts.length, 'toast 不重出');
        } finally { clock.restore(); }
    });

    return suite;
}

/** 假時鐘：只接管 defenseGuideClock，advance 時依到期順序執行 */
function fakeClock() {
    const saved = { set: defenseGuideClock.set, clear: defenseGuideClock.clear };
    let now = 0;
    let seq = 0;
    const queue: Array<{ at: number; id: number; fn: () => void; dead: boolean }> = [];
    defenseGuideClock.set = (fn: () => void, ms: number) => {
        const t = { at: now + ms, id: ++seq, fn, dead: false };
        queue.push(t);
        return t;
    };
    defenseGuideClock.clear = (h: unknown) => { if (h) (h as { dead: boolean }).dead = true; };
    return {
        advance(ms: number): void {
            const end = now + ms;
            for (;;) {
                const next = queue.filter(t => !t.dead && t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
                if (!next) break;
                next.dead = true;
                now = next.at;
                next.fn();
            }
            now = end;
        },
        restore(): void {
            defenseGuideClock.set = saved.set;
            defenseGuideClock.clear = saved.clear;
        },
    };
}

function toastBridge() {
    const toasts: Array<{ text: string; duration: number }> = [];
    const ctx: any = {
        deployRuntime: { showToast: (text: string, duration: number) => { toasts.push({ text, duration }); } },
        ctrl: { state: { battleEndAnnounced: false } },
    };
    const bridge: any = Object.create(BattleUIBridge.prototype);
    bridge.ctx = ctx;
    bridge.onGuideCardChanged = null;
    return { bridge, toasts, ctx };
}
