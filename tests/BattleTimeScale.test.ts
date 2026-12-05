/**
 * BattleTimeScale.test.ts — 戰場控制列 x2 加速（主戰場UI規格補充 v3-2，PROG-2-1867）
 *
 * x2 把每幀 dt 乘 2；切回 1 或離開戰場要還原成原本的 tick，不能疊乘。
 *
 * Unity 對照：測 Time.timeScale 設 2 後 deltaTime 變兩倍、設回 1 後恢復。
 */
import { battleTimeScale, effectiveBattleScale, ENEMY_TURN_PLAYBACK_SCALE, isEnemyTurnPlaybackActive, setBattlePaused, setBattleTimeScale, setEnemyTurnPlayback, setTimeScale, BATTLE_PAUSE_SCALE, resolvePhaseSwitch, PLAYBACK_SWITCH_DEFER_MAX_MS, type Tickable } from '../assets/scripts/battle/views/BattleTimeScale';
import { BattleUIBridge, createBattleSceneContext } from '../assets/scripts/battle/views/BattleUIBridge';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { floatPositionAnchorKey, floatRealLifeMs, FloatStaggerTracker } from '../assets/scripts/core/systems/FloatTextStyle';
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';

function fakeDirector(): Tickable & { seen: number[] } {
    const seen: number[] = [];
    return { seen, tick(dt: number) { seen.push(dt); } };
}

const noop = () => undefined;

export function createBattleTimeScaleSuite(): TestSuite {
    const suite = new TestSuite('BattleTimeScale (戰場 x2 加速 PROG-2-1867)');

    suite.test('x2：每幀 dt 乘 2；重複設 2 不會疊乘', () => {
        const d = fakeDirector();
        setTimeScale(d, 2);
        setTimeScale(d, 2);
        d.tick(0.016);
        assert.equals(0.032, d.seen[0]);
    });

    suite.test('切回 1 還原原本的 tick；不合法倍率視為 1', () => {
        const d = fakeDirector();
        const original = d.tick;
        setTimeScale(d, 2);
        assert.equals(1, setTimeScale(d, 1));
        assert.equals(original, d.tick);
        assert.equals(1, setTimeScale(d, 0));
        assert.equals(1, setTimeScale(d, Number.NaN));
        d.tick(0.016);
        assert.equals(0.016, d.seen[0]);
    });

    suite.test('戰場接線：控制列發 x2 即加速，解除訂閱（離開戰場）還原 1', () => {
        services().initialize();
        const bridge = new BattleUIBridge(createBattleSceneContext(), {} as any);
        bridge.subscribeEvents({ onEndTurn: noop, onPlayerDeployed: noop, onTactics: noop, onGeneralDuelRequest: noop, onReplay: noop });
        services().event.emit(EVENT_NAMES.BattleSpeedToggled, 2);
        assert.equals(2, battleTimeScale());
        services().event.emit(EVENT_NAMES.BattleSpeedToggled, 1);
        assert.equals(1, battleTimeScale());
        services().event.emit(EVENT_NAMES.BattleSpeedToggled, 2);
        bridge.unsubscribeEvents();
        assert.equals(1, battleTimeScale());
    });

    suite.test('PROG-2-9413：敵方回合 1.5 倍，與 x2 相乘；單挑中回原速；結束還原', () => {
        assert.equals(1.5, ENEMY_TURN_PLAYBACK_SCALE);
        setBattleTimeScale(1);
        setEnemyTurnPlayback(true);
        assert.isTrue(isEnemyTurnPlaybackActive());
        assert.equals(1.5, effectiveBattleScale());
        setBattleTimeScale(2);
        assert.equals(3, effectiveBattleScale());
        let duel = true;
        setEnemyTurnPlayback(true, () => duel);
        assert.equals(2, effectiveBattleScale(), '單挑面板開著不加速');
        duel = false;
        assert.equals(3, effectiveBattleScale(), '單挑結束當幀恢復');
        setBattlePaused(true);
        assert.equals(BATTLE_PAUSE_SCALE, effectiveBattleScale(), '奧義暫停優先');
        setBattlePaused(false);
        setEnemyTurnPlayback(false);
        assert.isFalse(isEnemyTurnPlaybackActive());
        assert.equals(2, effectiveBattleScale());
        setBattleTimeScale(1);
        assert.equals(1, effectiveBattleScale());
    });

    suite.test('PROG-2-9413：離開戰場（解除訂閱）一併還原敵方回合加速', () => {
        services().initialize();
        const bridge = new BattleUIBridge(createBattleSceneContext(), {} as any);
        bridge.subscribeEvents({ onEndTurn: noop, onPlayerDeployed: noop, onTactics: noop, onGeneralDuelRequest: noop, onReplay: noop });
        setEnemyTurnPlayback(true);
        bridge.unsubscribeEvents();
        assert.isFalse(isEnemyTurnPlaybackActive());
        assert.equals(1, effectiveBattleScale());
    });

    suite.test('PROG-2-10363：有單位在移動時延後切換倍率，停下當幀才切；逾時硬切', () => {
        assert.isTrue(resolvePhaseSwitch(false, 0, PLAYBACK_SWITCH_DEFER_MAX_MS), '沒人在動立刻切');
        assert.isFalse(resolvePhaseSwitch(true, 100, PLAYBACK_SWITCH_DEFER_MAX_MS), '移動中等待');
        assert.isTrue(resolvePhaseSwitch(true, PLAYBACK_SWITCH_DEFER_MAX_MS, PLAYBACK_SWITCH_DEFER_MAX_MS), '逾時硬切');
        setBattleTimeScale(1);
        let busy = true;
        setEnemyTurnPlayback(true, null, () => busy);
        assert.equals(1, effectiveBattleScale(), '移動中進入敵方回合，倍率先不變');
        assert.isTrue(isEnemyTurnPlaybackActive());
        busy = false;
        assert.equals(1.5, effectiveBattleScale(), '移動停下後才生效');
        busy = true;
        setEnemyTurnPlayback(false, null, () => busy);
        assert.equals(1.5, effectiveBattleScale(), '還原也要等移動結束');
        busy = false;
        assert.equals(1, effectiveBattleScale());
        setEnemyTurnPlayback(true, null, () => true);
        setEnemyTurnPlayback(false);
        assert.equals(1, effectiveBattleScale(), '沒給探針（離開戰場）一律立刻還原');
        setBattleTimeScale(1);
    });

    suite.test('PROG-2-10363：跳字錯開佔位換算真實時間；座標錨點同格同鍵', () => {
        assert.equals(450, floatRealLifeMs(900, 2));
        assert.equals(900, floatRealLifeMs(900, 1));
        assert.equals(900 / 0.25, floatRealLifeMs(900, 0.0001), '暫停極小倍率被夾住');
        assert.equals(floatPositionAnchorKey({ x: 0.86, z: 0.4 }), floatPositionAnchorKey({ x: 0.9, z: 0.45 }));
        assert.isTrue(floatPositionAnchorKey({ x: 0, z: 0 }) !== floatPositionAnchorKey({ x: 0.86, z: 0 }));
        // x2 下字 450ms 就消失；真實時間 500ms 後新字應回到第一格（不再被 900ms 佔位擠開）
        const t = new FloatStaggerTracker();
        t.place('u', 0, floatRealLifeMs(900, 2), 40);
        assert.equals(0, t.place('u', 500, floatRealLifeMs(900, 2), 40).index);
    });

    suite.test('PROG-2-10363：playDeploy 在等模型前先隱藏單位；超額跳字改快速淡出；呼叫端補錨點', () => {
        const root = join(__dirname, '..', 'assets', 'scripts');
        const unit = readFileSync(join(root, 'battle', 'views', 'UnitRenderer.ts'), 'utf8');
        const fn = unit.slice(unit.indexOf('public async playDeploy('), unit.indexOf('public animateMove('));
        assert.isTrue(fn.indexOf('view.deployHidden = true') > 0 && fn.indexOf('view.deployHidden = true') < fn.indexOf('await this.ensureTroopFormation'), '先隱藏再 await');
        assert.isTrue(fn.includes('deployHidden = false'), 'finally 解除');
        assert.isTrue(unit.includes('if (view.deployHidden) { this.applyDeployHidden(view); return; }'), 'refresh 夾進來也維持隱藏');
        const ft = readFileSync(join(root, 'core', 'systems', 'FloatTextSystem.ts'), 'utf8');
        assert.isTrue(ft.includes('floatEvictFadeSec()') && ft.includes('.to(fadeSec, { opacity: 0 })'));
        const act = readFileSync(join(root, 'core', 'systems', 'ActionSystem.ts'), 'utf8');
        const eff = readFileSync(join(root, 'core', 'systems', 'EffectSystem.ts'), 'utf8');
        assert.isTrue(act.includes('ctx.targetUnitIds[i]') && eff.includes('floatPositionAnchorKey(position)'));
    });

    return suite;
}
