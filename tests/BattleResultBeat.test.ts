// @spec-source → PROG-2-9427 勝敗結算演出打磨
/**
 * BattleResultBeat.test.ts — 分出勝負先打勝敗橫幅停一拍再開結算窗；主動撤退立即開；離開戰場不再開窗。
 *
 * Unity 對照：驗 Coroutine 先播 Banner、WaitForSeconds 後才開結算面板。
 */
import { TestSuite, assert } from './TestRunner';
import { BATTLE_RESULT_BEAT, FINAL_BLOW_WAIT, battleResultBannerOf, shouldHoldBeforeResult, shouldPlayOutFinalBlow } from '../assets/scripts/battle/shared/BattleResultBeat';
import { setEnemyTurnPlayback } from '../assets/scripts/core/systems/BattleTimeScale';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
const { Node } = require('cc');
const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');
const noop = () => undefined;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function makeBridge() {
    services().initialize();
    const shown: Array<{ result: string; generalId?: string; retreated?: boolean }> = [];
    const preloaded: Array<string | undefined> = [];
    const banners: Array<{ text: string; sec: number }> = [];
    const ctx = createBattleSceneContext();
    ctx.pg = { id: 'liu-bei' };
    ctx.resultPopup = {
        node: new Node('Result'),
        showResult: (result: string, _d?: string, generalId?: string, retreated?: boolean) => { shown.push({ result, generalId, retreated }); },
        preloadAvatar: (id?: string) => { preloaded.push(id); },
    };
    ctx.deployRuntime = { node: new Node('Deploy'), showToast: noop, showTurnBanner: (text: string, _c: unknown, sec: number) => { banners.push({ text, sec }); } };
    const bridge = new BattleUIBridge(ctx, {});
    bridge['_settleRosterBattle'] = () => [];
    bridge['appendLog'] = noop;
    bridge.refreshBattleViews = noop;
    return { bridge, shown, preloaded, banners, ctx };
}

export function createBattleResultBeatSuite(): TestSuite {
    const suite = new TestSuite('BattleResultBeat');

    suite.test('橫幅文字：勝利／敗北／回合用盡判敗顯示撤退／平手；未知結果不打橫幅', () => {
        assert.equals('勝利', battleResultBannerOf('player-win')?.text);
        assert.equals('敗北', battleResultBannerOf('enemy-win')?.text);
        assert.equals('撤退', battleResultBannerOf('enemy-win', true)?.text);
        assert.equals('平手', battleResultBannerOf('draw')?.text);
        assert.equals('援軍解圍', battleResultBannerOf('player-win', false, '援軍解圍')?.text);
        assert.equals('勝利', battleResultBannerOf('player-win', false, undefined)?.text);
        assert.equals(null, battleResultBannerOf('???'));
        assert.isTrue(BATTLE_RESULT_BEAT.bannerSec * 1000 > BATTLE_RESULT_BEAT.popupDelayMs, '橫幅要撐到結算窗開出來');
    });

    suite.test('要不要停一拍：主動撤退不停；回合用盡（也帶 retreated）照樣停', () => {
        assert.isTrue(shouldHoldBeforeResult({}));
        assert.isTrue(!shouldHoldBeforeResult({ retreated: true }));
        assert.isTrue(shouldHoldBeforeResult({ retreated: true, timeUp: true }));
        assert.isTrue(shouldHoldBeforeResult({ retreated: true, cause: 'time-up' }));
    });

    suite.test('打贏：先打勝利橫幅並預載頭像，停頓後才開結算窗', () => {
        const { bridge, shown, preloaded, banners } = makeBridge();
        try {
            bridge['_onBattleEnded']({ result: 'player-win', cause: 'general' });
            assert.equals(0, shown.length, '停頓期間不開結算窗');
            assert.equals('勝利', banners[0]?.text);
            assert.equals(BATTLE_RESULT_BEAT.bannerSec, banners[0]?.sec);
            assert.equals('liu-bei', preloaded[0]);
            assert.isTrue(bridge['_flushResultBeat'](), '計時到點時開窗');
            assert.equals(1, shown.length);
            assert.equals('player-win', shown[0].result);
            assert.equals('liu-bei', shown[0].generalId);
            assert.isTrue(!bridge['_flushResultBeat'](), '只開一次');
        } finally { bridge.unsubscribeEvents(); }
    });

    suite.test('主動撤退：不打橫幅、立即開結算窗', () => {
        const { bridge, shown, banners } = makeBridge();
        try {
            bridge['_onBattleEnded']({ result: 'enemy-win', retreated: true });
            assert.equals(1, shown.length);
            assert.equals(true, shown[0].retreated);
            assert.equals(0, banners.length);
        } finally { bridge.unsubscribeEvents(); }
    });

    suite.test('停頓中離開戰場：不再開結算窗', () => {
        const { bridge, shown } = makeBridge();
        bridge['_onBattleEnded']({ result: 'enemy-win', cause: 'general' });
        bridge.unsubscribeEvents();
        assert.isTrue(!bridge['_flushResultBeat']());
        assert.equals(0, shown.length);
    });

    suite.test('最後一擊等待條件：只有敵方回合、演出還在播、非 auto、非主動撤退才等', () => {
        const playing = { enemyTurn: true, draining: true };
        assert.isTrue(shouldPlayOutFinalBlow({ cause: 'general' }, playing));
        assert.isTrue(!shouldPlayOutFinalBlow({ cause: 'general' }, { enemyTurn: false, draining: true }));
        assert.isTrue(!shouldPlayOutFinalBlow({ cause: 'general' }, { enemyTurn: true, draining: false }));
        assert.isTrue(!shouldPlayOutFinalBlow({ cause: 'auto' }, playing), '極速決戰／略過不等');
        assert.isTrue(!shouldPlayOutFinalBlow({ retreated: true }, playing), '主動撤退不等');
        assert.isTrue(shouldPlayOutFinalBlow({ retreated: true, timeUp: true }, playing), '回合用盡判敗要等');
        assert.isTrue(FINAL_BLOW_WAIT.maxMs > FINAL_BLOW_WAIT.pollMs, '逾時上限要大於輪詢間隔');
    });

    suite.test('敵方回合佇列播放中分出勝負：先不結算，佇列清空後才結算，且只結算一次', async () => {
        const { bridge, banners, ctx } = makeBridge();
        let settle = 0;
        bridge['_settleRosterBattle'] = () => { settle++; return []; };
        setEnemyTurnPlayback(true);
        try {
            ctx.combatVisualQueue.push({} as any);
            ctx.isDrainingCombatVisual = true;
            bridge['_onBattleEnded']({ result: 'enemy-win', cause: 'general' });
            assert.equals(1, ctx.combatVisualQueue.length, '最後一擊還在佇列裡，不能被清掉');
            assert.equals(0, banners.length, '等待中不結算');
            await sleep(FINAL_BLOW_WAIT.pollMs * 2.5);
            assert.equals(0, banners.length, '佇列還沒播完不結算');
            assert.equals(0, settle);
            ctx.combatVisualQueue.length = 0;
            ctx.isDrainingCombatVisual = false;
            await sleep(FINAL_BLOW_WAIT.pollMs * 2.5);
            assert.equals(1, banners.length, '佇列清空後才結算');
            assert.equals(1, settle, '只結算一次');
        } finally {
            ctx.combatVisualQueue.length = 0;
            ctx.isDrainingCombatVisual = false;
            setEnemyTurnPlayback(false);
            bridge.unsubscribeEvents();
        }
    });

    suite.test('佇列永不清空：超過逾時仍照常結算（不真的等 8 秒，把等待起點往前調）', async () => {
        const { bridge, banners, ctx } = makeBridge();
        setEnemyTurnPlayback(true);
        try {
            ctx.combatVisualQueue.push({} as any);
            bridge['_onBattleEnded']({ result: 'enemy-win', cause: 'general' });
            assert.equals(0, banners.length);
            bridge['_finalBlowStartedAt'] = Date.now() - FINAL_BLOW_WAIT.maxMs - 1;
            await sleep(FINAL_BLOW_WAIT.pollMs * 2.5);
            assert.equals(1, banners.length, '逾時後照常結算');
            assert.isTrue(bridge['_finalBlowPending'] === null, '結算後不留待辦');
        } finally {
            ctx.combatVisualQueue.length = 0;
            setEnemyTurnPlayback(false);
            bridge.unsubscribeEvents();
        }
    });

    suite.test('極速決戰（cause auto）：敵方回合佇列播放中也立即結算', () => {
        const { bridge, banners, ctx } = makeBridge();
        setEnemyTurnPlayback(true);
        try {
            ctx.combatVisualQueue.push({} as any);
            bridge['_onBattleEnded']({ result: 'player-win', cause: 'auto' });
            assert.equals(1, banners.length, '立即結算');
            assert.isTrue(bridge['_finalBlowPending'] === null);
        } finally {
            ctx.combatVisualQueue.length = 0;
            setEnemyTurnPlayback(false);
            bridge.unsubscribeEvents();
        }
    });

    suite.test('等待最後一擊中按撤退：立即結算，之後再按不重複開窗', () => {
        const { bridge, shown, banners, ctx } = makeBridge();
        let settle = 0;
        bridge['_settleRosterBattle'] = () => { settle++; return []; };
        ctx.ctrl = { state: { battleEndAnnounced: true, getGeneral: () => undefined, units: new Map() }, isPreviewSortie: () => false } as any;
        setEnemyTurnPlayback(true);
        try {
            ctx.combatVisualQueue.push({} as any);
            bridge['_onBattleEnded']({ result: 'enemy-win', cause: 'general' });
            assert.equals(0, settle);
            bridge['_onRetreatRequested']();
            assert.equals(1, settle, '撤退時立即結算');
            assert.equals(1, banners.length, '橫幅已打');
            assert.isTrue(bridge['_finalBlowPending'] === null);
            bridge['_onRetreatRequested']();
            assert.equals(1, shown.length, '第二次按撤退把停頓中的結算窗開出來');
            bridge['_onRetreatRequested']();
            assert.equals(1, shown.length, '之後不重複開窗');
            assert.equals(1, settle, '不重複結算');
        } finally {
            ctx.combatVisualQueue.length = 0;
            setEnemyTurnPlayback(false);
            bridge.unsubscribeEvents();
        }
    });

    suite.test('等待最後一擊中離開戰場：仍補做戰後結算（寫名冊與獎勵），但不開結算窗', () => {
        const { bridge, shown, ctx } = makeBridge();
        let settle = 0;
        bridge['_settleRosterBattle'] = () => { settle++; return []; };
        setEnemyTurnPlayback(true);
        try {
            ctx.combatVisualQueue.push({} as any);
            bridge['_onBattleEnded']({ result: 'player-win', cause: 'general' });
            bridge.unsubscribeEvents();
            assert.equals(1, settle, '名冊與獎勵寫入不能漏');
            assert.equals(0, shown.length, '不開結算窗');
            assert.isTrue(!bridge['_flushResultBeat'](), '不留待開的結算窗');
            assert.isTrue(bridge['_finalBlowPending'] === null);
        } finally {
            ctx.combatVisualQueue.length = 0;
            setEnemyTurnPlayback(false);
        }
    });

    return suite;
}
