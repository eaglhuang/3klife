// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；PROG-2-11104 敵方回合視覺佇列等待上限
/**
 * EnemyTurnDrainBudget.test.ts — 模擬多單位多放招的敵方回合，量佇列需要多久、回合收尾時是否還沒播完。
 *
 * 用真的 TurnFlowManager 跑 onEndTurn；時鐘以真實秒為準：scheduleOnce 的遊戲秒除以播放倍率，
 * 演出任務的時長依正式常數分成「真實時間」（UnitRenderer 的 setTimeout）與「遊戲時間」兩段。
 */
import { TestSuite, assert } from './TestRunner';
import { BATTLE_TURN_FLOW_TIMING, BATTLE_VISUAL_TIMING, enemyDrainMaxPollAttempts } from '../assets/scripts/battle/views/BattlePresentationTiming';
import { battleTimeScale, ENEMY_TURN_PLAYBACK_SCALE, isEnemyTurnPlaybackActive, setBattleTimeScale, setEnemyTurnPlayback } from '../assets/scripts/core/systems/BattleTimeScale';
import { ATTACK_IMPACT_SEC } from '../assets/scripts/battle/shared/AttackShotStyle';
import { SKILL_CAST_TIMING } from '../assets/scripts/battle/shared/SkillCastPresentation';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
// Cocos view 模組使用 CLI register-cc-test-stub；不將整個 Editor UI 型別樹引入 headless tsconfig。
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');

interface Task { real: number; game: number }
interface Turn { attacks: number; deaths: number; casts: number; generalHits: number }

const scale = (): number => battleTimeScale() * (isEnemyTurnPlaybackActive() ? ENEMY_TURN_PLAYBACK_SCALE : 1);

function tasksOf(turn: Turn): Task[] {
    const v = BATTLE_VISUAL_TIMING;
    const list: Task[] = [];
    for (let i = 0; i < turn.casts; i++) list.push({ real: 0, game: SKILL_CAST_TIMING.chargeSec });
    for (let i = 0; i < turn.attacks; i++) list.push({ real: v.hitAwaitSec, game: ATTACK_IMPACT_SEC.slash });
    for (let i = 0; i < turn.deaths; i++) list.push({ real: v.deathAwaitSec, game: 0 });
    for (let i = 0; i < turn.generalHits; i++) list.push({ real: v.hitAwaitSec, game: 0 });
    return list;
}

/** 回傳：敵方佇列需要的真實秒數，以及回合收尾（finalizeEnemyTurn）時還沒播完的任務數 */
function simulate(turn: Turn, userScale: number): { needSec: number; leftAtFinalize: number } {
    services().initialize();
    let now = 0;
    const timers: Array<{ at: number; fn: () => void }> = [];
    const after = (sec: number, fn: () => void): void => { timers.push({ at: now + sec, fn }); };
    // 照引擎行為：同一個函式仍在排程中（含正在執行）時再排，不會新增
    const live = new Set<() => void>();
    const scene = { isValid: true, scheduleOnce: (fn: () => void, delay = 0) => { if (live.has(fn)) return; live.add(fn); after(delay / scale(), () => { try { fn(); } finally { live.delete(fn); } }); } };
    const ctx: any = { isAdvancingTurn: false, isDuelPanelActive: false, isDrainingCombatVisual: false, combatVisualQueue: [] as Task[] };
    let startedAt = 0, endedAt = 0, left = -1, running = 0;
    const next = (): void => {
        const task: Task | undefined = ctx.combatVisualQueue.shift();
        if (!task) { running = 0; ctx.isDrainingCombatVisual = false; endedAt = now; return; }
        running = 1;
        after(task.real + task.game / scale(), next);
    };
    ctx.ctrl = {
        canAdvanceBattleTurn: () => true,
        isDuelChallengeResolved: () => true,
        resolvePlayerTurn: () => 'ongoing',
        resolveEnemyTurn: () => {
            startedAt = now;
            ctx.combatVisualQueue.push(...tasksOf(turn));
            ctx.isDrainingCombatVisual = true;
            // 佇列開播前先等移動走完（有真實時間上限）
            after(Math.min(BATTLE_VISUAL_TIMING.moveAdvanceSec / scale(), BATTLE_VISUAL_TIMING.movementIdleMaxWaitMs / 1000), next);
        },
        finalizeEnemyTurn: () => { left = ctx.combatVisualQueue.length + running; },
    };
    const bridge = { refreshBattleViews() {}, hideEnemyThinkingPanel() {}, showEnemyThinkingPanel() {}, playTurnBanner() {} };
    const flow = new TurnFlowManager(ctx, scene as any, bridge as any);
    try {
        setBattleTimeScale(userScale);
        flow.onEndTurn();
        while (timers.length > 0 && now < 120) {
            timers.sort((a, b) => a.at - b.at);
            const item = timers.shift()!;
            now = item.at;
            item.fn();
        }
    } finally {
        setEnemyTurnPlayback(false);
        setBattleTimeScale(1);
    }
    return { needSec: endedAt - startedAt, leftAtFinalize: left };
}

const CROWDED: Turn = { attacks: 10, deaths: 4, casts: 2, generalHits: 2 };
const HEAVY: Turn = { attacks: 14, deaths: 6, casts: 3, generalHits: 2 };

export function createEnemyTurnDrainBudgetSuite(): TestSuite {
    const suite = new TestSuite('EnemyTurnDrainBudget');

    suite.test('多單位多放招的敵方回合：收尾時佇列已播完（x1 與 x2）', () => {
        for (const turn of [CROWDED, HEAVY]) {
            for (const userScale of [1, 2]) {
                const r = simulate(turn, userScale);
                console.log(`[drain-sim] x${userScale} attacks=${turn.attacks} need=${r.needSec.toFixed(2)}s left=${r.leftAtFinalize}`);
                assert.equals(0, r.leftAtFinalize, `x${userScale} 攻擊 ${turn.attacks}：需 ${r.needSec.toFixed(1)}s，收尾時剩 ${r.leftAtFinalize}`);
                assert.isTrue(r.needSec < BATTLE_TURN_FLOW_TIMING.enemyDrainHardMaxRealSec);
            }
        }
    });

    suite.test('x2 倍速的佇列時間比 x1 短（不拖慢）', () => {
        assert.isTrue(simulate(HEAVY, 2).needSec < simulate(HEAVY, 1).needSec);
    });

    suite.test('輪詢上限：空佇列維持原值、隨排隊數放寬、有真實秒數硬上限', () => {
        const t = BATTLE_TURN_FLOW_TIMING;
        assert.equals(t.combatDrainMaxPollAttempts, enemyDrainMaxPollAttempts(0, 3));
        assert.equals(t.combatDrainMaxPollAttempts, enemyDrainMaxPollAttempts(1, 1.5));
        assert.isTrue(enemyDrainMaxPollAttempts(20, 3) > enemyDrainMaxPollAttempts(10, 3));
        const hard = Math.ceil(t.enemyDrainHardMaxRealSec * 3 / t.combatDrainPollIntervalSec);
        assert.equals(hard, enemyDrainMaxPollAttempts(9999, 3));
    });

    suite.test('每段約 1 秒的演出（壓力情境）：x2 倍速下輪詢預算仍涵蓋真實秒數（PROG-2-11119）', () => {
        // 壓力實測：每回合 10 段 setTimeout 1 秒，x2（玩家 2 × 敵方 1.5 = 3）原先只等 7 真實秒，差約 0.2 秒
        const t = BATTLE_TURN_FLOW_TIMING;
        const scale = 2 * ENEMY_TURN_PLAYBACK_SCALE;
        for (const pending of [5, 10]) {
            const budget = enemyDrainMaxPollAttempts(pending, scale);
            const realCoveredSec = budget * t.combatDrainPollIntervalSec / scale;
            assert.isTrue(realCoveredSec >= pending, `pending ${pending}：預算只涵蓋 ${realCoveredSec.toFixed(2)} 真實秒，不足 ${pending} 秒`);
        }
    });

    return suite;
}
