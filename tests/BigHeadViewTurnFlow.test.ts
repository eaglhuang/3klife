/**
 * BigHeadViewTurnFlow.test.ts — 直屏大頭版：走玩家真正用的 TurnFlowManager 分段流程比對兩種視角。
 * 流程：結束回合（onEndTurn）→ resolvePlayerTurn → resolveEnemyTurn → finalizeEnemyTurn → finalizeAdvance。
 * 不走 BattleController.advanceTurn（那不是玩家路徑）。視角只是畫面狀態，TurnFlowManager 不收視角參數。
 * 逐回合記錄：雙方兵數、每個單位格位、主將血與精力、本回合勝負、流程段落；同一種子跑正面與斜角，逐項比對。
 */
import * as fs from 'fs';
import * as path from 'path';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { DeterministicRngSession } from '../assets/scripts/shared/foundation/DeterministicRng';
import { toggleBattleViewMode, type BattleViewMode } from '../assets/scripts/battle/shared/BigHeadViewMode';
import { TestSuite, assert } from './TestRunner';
import { EngineLikeClock as FakeClock } from './helpers/engineLikeClock';
// Cocos view 模組使用 CLI register-cc-test-stub；與 TurnFlowAutoPlay 同款改用 require 載入。
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');

/** 打滿的回合上限（分出勝負也提前停） */
const MAX_TURNS = 12;
/** 中途切換：第幾回合（1 起算）起切到正面；之前用斜角 */
const SWITCH_AT = 6;
/** 假時鐘每步前進的遊戲秒數；每步後清微任務，讓單挑等非同步收尾跑完 */
const FLOW_STEP_SEC = 0.5;
/** 單一回合的步數上限（超過視為卡住） */
const FLOW_MAX_STEPS = 600;
/** 一回合完整流程的最後一段 */
const FLOW_END = 'finalizeAdvance';

interface TurnRow {
    turn: number;
    playerTroops: number;
    enemyTroops: number;
    units: string[];
    playerGeneralHp: number;
    enemyGeneralHp: number;
    playerSp: number;
    enemySp: number;
    result: string;
    /** 本回合走過的流程段落（順序即路徑證據） */
    stages: string[];
    /** 結束回合前的派兵動作（玩家兵全滅時才派，與視角無關） */
    deploy: string;
}

interface FlowRun {
    rows: TurnRow[];
    result: string;
    endTurn: number;
    turnsPlayed: number;
    stalled: boolean;
    viewLog: string[];
    /** 卡住時，結束回合前的閘門狀態（診斷用） */
    stallNote: string;
}

function pressViewButton(mode: BattleViewMode): BattleViewMode {
    return toggleBattleViewMode(mode, { enabled: true, busy: false });
}

/** 兩位十六進位重複 32 次（64 字元小寫 hex）；第 i 組 = i 的兩位 hex */
function seedList(count: number): string[] {
    return Array.from({ length: count }, (_, i) => i.toString(16).padStart(2, '0').repeat(32));
}

async function flushMicrotasks(): Promise<void> {
    for (let k = 0; k < 10; k++) await Promise.resolve();
}

function createGeneral(id: string, faction: Faction, skillId: string): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 100, int: 90, lea: 90, luk: 0,
        skillId, battlePrimarySkillId: skillId,
    });
}

function createTroop(id: string, faction: Faction, lane: number, row: number): TroopUnit {
    const unit = new TroopUnit(id, TroopType.Infantry, faction, { hp: 120, attack: 35, defense: 2, moveRange: 1, attackRange: 1 });
    unit.moveTo(lane, row);
    return unit;
}

function aliveTroops(ctrl: BattleController, faction: Faction): number {
    return Array.from(ctrl.state.units.values())
        .filter((u) => u.faction === faction && !u.isDead()).length;
}

function unitPositions(ctrl: BattleController): string[] {
    return Array.from(ctrl.state.units.values())
        .map((u) => `${u.id}@${u.lane},${u.depth}:${u.currentHp}`)
        .sort();
}

/**
 * 走 TurnFlowManager 跑一場（最多 MAX_TURNS 回合）。
 * viewFor(回合數) 決定該回合開始前的視角；視角不同時按一次視角鈕（只改畫面狀態）。
 */
async function runFlow(seed: string, viewFor: (turnNo: number) => BattleViewMode): Promise<FlowRun> {
    services().initialize();
    const rng = new DeterministicRngSession(seed);
    services().session.setRandomSource(() => rng.nextUint32('battle') / 4294967296);
    const playerGeneral = createGeneral('guan-yu', Faction.Player, 'guan-yu-slash');
    const enemyGeneral = createGeneral('sima-yi', Faction.Enemy, 'sima-yi-shadow');
    const ctrl = new BattleController();
    ctrl.initBattle(playerGeneral, enemyGeneral);
    ctrl.state.addUnit(createTroop('p-1', Faction.Player, 0, 1));
    ctrl.state.addUnit(createTroop('p-2', Faction.Player, 2, 1));
    ctrl.state.addUnit(createTroop('e-1', Faction.Enemy, 0, 5));
    ctrl.state.addUnit(createTroop('e-2', Faction.Enemy, 2, 5));

    const clock = new FakeClock();
    // 單挑彈窗：固定回覆「避戰」（decline），與視角無關
    const listeners = new Map<string, () => void>();
    const duelPanel = {
        node: {
            on: (ev: string, fn: () => void) => { listeners.set(ev, fn); },
            off: (ev: string) => { listeners.delete(ev); },
        },
        show: () => { clock.scene.scheduleOnce(() => listeners.get('duelRejected')?.(), 0.5); },
    };
    const ctx: any = {
        ctrl, isAdvancingTurn: false, isDuelPanelActive: false, isDrainingCombatVisual: false,
        duelChallengePanel: duelPanel, deployRuntime: { showToast() {} },
    };
    const bridge = {
        isAutoPlayActive: false,
        refreshBattleViews() {}, hideEnemyThinkingPanel() {}, showEnemyThinkingPanel() {}, playTurnBanner() {},
        resolveDuelPresentation: async () => 'ongoing',
    };
    const flow = new TurnFlowManager(ctx, clock.scene as any, bridge as any);

    // 段落紀錄：包住 ctrl 的三段結算與 flow 的 finalizeAdvance（實例屬性覆寫，流程內部呼叫會走到這裡）
    const stages: string[] = [];
    let roundResult = 'ongoing';
    for (const name of ['resolvePlayerTurn', 'resolveEnemyTurn', 'finalizeEnemyTurn'] as const) {
        const original = (ctrl as any)[name].bind(ctrl);
        (ctrl as any)[name] = (): string => {
            const r: string = original();
            stages.push(`${name}=${r}`);
            if (name === 'finalizeEnemyTurn' || r !== 'ongoing') roundResult = r;
            return r;
        };
    }
    const finalizeOriginal = flow.finalizeAdvance.bind(flow);
    flow.finalizeAdvance = (): void => { stages.push(FLOW_END); finalizeOriginal(); };

    const rows: TurnRow[] = [];
    const viewLog: string[] = [];
    let view: BattleViewMode = 'angled';
    let result = 'ongoing';
    let stalled = false;
    let stallNote = '';
    for (let turnNo = 1; turnNo <= MAX_TURNS && result === 'ongoing' && !stalled; turnNo++) {
        const target = viewFor(turnNo);
        if (view !== target) view = pressViewButton(view);
        viewLog.push(`${turnNo}:${view}`);
        ctx.bigHeadViewMode = view; // 只是畫面狀態，流程不讀

        // 玩家兵全滅時，TurnFlowManager 會擋下結束回合並要求先派兵：這裡照玩家做的派兵（依序試 1、0、2 路步兵）
        let deployNote = '';
        if (aliveTroops(ctrl, Faction.Player) === 0) {
            for (const lane of [1, 0, 2]) {
                if (ctrl.deployTroop(TroopType.Infantry, lane)) { deployNote = `派兵第${lane}路`; break; }
            }
            if (!deployNote) deployNote = '派兵失敗';
        }
        stages.length = 0;
        roundResult = 'ongoing';
        const gate = JSON.stringify({
            canAdvance: ctrl.canAdvanceBattleTurn(), duelPanel: ctx.isDuelPanelActive, waitingPlacement: ctrl.isWaitingDuelPlacement,
            ended: ctrl.state.battleEndAnnounced === true, advancing: ctx.isAdvancingTurn,
            playerAlive: aliveTroops(ctrl, Faction.Player), canAct: ctrl.canStillPlayerAct(), progress: ctrl.getPlayerDeployProgress?.() ?? null,
        });
        flow.onEndTurn();
        let steps = 0;
        while (ctx.isAdvancingTurn && steps < FLOW_MAX_STEPS) {
            clock.advance(FLOW_STEP_SEC);
            await flushMicrotasks();
            steps += 1;
        }
        const completed = !ctx.isAdvancingTurn && stages.length > 0 && stages[stages.length - 1] === FLOW_END
            && stages[0].startsWith('resolvePlayerTurn=')
            && (roundResult !== 'ongoing' || stages.includes('finalizeEnemyTurn=ongoing'));
        stalled = !completed;
        if (stalled && stages.length === 0) stallNote = `第 ${turnNo} 回合 onEndTurn 未進入推進：${gate}`;
        result = roundResult;
        rows.push({
            turn: services().battle.getSnapshot().turn,
            playerTroops: aliveTroops(ctrl, Faction.Player),
            enemyTroops: aliveTroops(ctrl, Faction.Enemy),
            units: unitPositions(ctrl),
            playerGeneralHp: playerGeneral.currentHp,
            enemyGeneralHp: enemyGeneral.currentHp,
            playerSp: playerGeneral.currentSp,
            enemySp: enemyGeneral.currentSp,
            result,
            stages: stages.slice(),
            deploy: deployNote,
        });
    }
    return {
        rows, result,
        endTurn: rows.length > 0 ? rows[rows.length - 1].turn : 0,
        turnsPlayed: rows.length,
        stalled,
        viewLog,
        stallNote,
    };
}

/** 兩段紀錄第一個不同的地方（回合、欄位、兩邊的值）；全部相同回空字串 */
function firstDiff(a: FlowRun, b: FlowRun): string {
    if (a.stalled !== b.stalled) return `流程卡住與否不同 ${a.stalled}/${b.stalled}`;
    const n = Math.max(a.rows.length, b.rows.length);
    for (let i = 0; i < n; i++) {
        const ra = a.rows[i] as unknown as Record<string, unknown> | undefined;
        const rb = b.rows[i] as unknown as Record<string, unknown> | undefined;
        if (!ra || !rb) return `第 ${i + 1} 回合缺列（${a.rows.length}/${b.rows.length} 回合）`;
        for (const key of Object.keys(ra)) {
            if (JSON.stringify(ra[key]) !== JSON.stringify(rb[key])) {
                return `第 ${ra.turn} 回合 ${key}：${JSON.stringify(ra[key])} ≠ ${JSON.stringify(rb[key])}`;
            }
        }
    }
    for (const key of ['result', 'endTurn', 'turnsPlayed'] as const) {
        if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) return `總結 ${key}：${String(a[key])} ≠ ${String(b[key])}`;
    }
    return '';
}

export function createBigHeadViewTurnFlowSuite(): TestSuite {
    const suite = new TestSuite('BigHeadViewTurnFlow (TurnFlowManager 分段流程：同種子兩視角逐項一致)');

    suite.test('5 組種子：TurnFlowManager 分段流程逐回合比對，正面與斜角的兵數、格位、勝負、結束回合全部相同', async () => {
        const stallReport: string[] = [];
        const report: string[] = [];
        for (const seed of seedList(5)) {
            const front = await runFlow(seed, () => 'front');
            const angled = await runFlow(seed, () => 'angled');
            const label = seed.slice(0, 4);
            if (front.stalled || angled.stalled) stallReport.push(`${label}: 有回合未走完分段流程（正面卡住=${front.stalled}，斜角卡住=${angled.stalled}）${front.stallNote}`);
            const d = firstDiff(front, angled);
            if (d) report.push(`${label}: ${d}`);
        }
        assert.isTrue(stallReport.length === 0, '分段流程未走完：' + stallReport.join('；'));
        assert.isTrue(report.length === 0, '兩視角不一致：' + report.join('；'));
    });

    suite.test(`戰鬥中途切換視角：前 ${SWITCH_AT - 1} 回合斜角、第 ${SWITCH_AT} 回合起正面，結果與兩種全程視角逐項一致`, async () => {
        const seed = seedList(5)[0];
        const mixed = await runFlow(seed, (t) => (t < SWITCH_AT ? 'angled' : 'front'));
        const front = await runFlow(seed, () => 'front');
        const angled = await runFlow(seed, () => 'angled');
        assert.isTrue(mixed.rows.length >= SWITCH_AT, `種子未打到第 ${SWITCH_AT} 回合（實際 ${mixed.rows.length} 回合），切換沒有發生`);
        assert.isTrue(
            mixed.viewLog.includes(`${SWITCH_AT - 1}:angled`) && mixed.viewLog.includes(`${SWITCH_AT}:front`),
            '視角切換紀錄不對：' + mixed.viewLog.join(','),
        );
        const dFront = firstDiff(mixed, front);
        assert.isTrue(dFront === '', '中途切換 vs 全程正面：' + dFront);
        const dAngled = firstDiff(mixed, angled);
        assert.isTrue(dAngled === '', '中途切換 vs 全程斜角：' + dAngled);
    });

    suite.test('20 組種子：每組走完分段流程到打滿 12 回合或分出勝負；兩視角逐項一致；打滿 12 回合的組數 ≥ 10', async () => {
        const stallReport: string[] = [];
        const report: string[] = [];
        const distribution: string[] = [];
        let fullTwelve = 0;
        let decided = 0;
        for (const seed of seedList(20)) {
            const front = await runFlow(seed, () => 'front');
            const angled = await runFlow(seed, () => 'angled');
            const label = seed.slice(0, 4);
            if (front.stalled || angled.stalled) stallReport.push(`${label}: ${front.stallNote || angled.stallNote || '有回合未走完分段流程'}`);
            const d = firstDiff(front, angled);
            if (d) report.push(`${label}: ${d}`);
            const isFull = front.result === 'ongoing' && front.turnsPlayed === MAX_TURNS;
            if (isFull) fullTwelve += 1;
            else decided += 1;
            distribution.push(`${label}:${isFull ? '滿12' : String(front.result) + '@' + String(front.endTurn)}`);
        }
        assert.isTrue(stallReport.length === 0, '分段流程未走完：' + stallReport.join('；'));
        assert.isTrue(report.length === 0, '兩視角不一致的種子：' + report.join('；'));
        assert.isTrue(
            fullTwelve >= 10,
            `打滿 12 回合的組數 ${fullTwelve}（分勝負 ${decided}），應 ≥ 10；分布：${distribution.join(' ')}`,
        );
    });

    suite.test('TurnFlowManager 與 BattleController 結算路徑沒有視角分支（原始碼不含大頭視角欄位）', () => {
        const files = [
            '../assets/scripts/battle/views/TurnFlowManager.ts',
            '../assets/scripts/battle/controllers/BattleController.ts',
        ];
        const hits: string[] = [];
        for (const rel of files) {
            const lines = fs.readFileSync(path.resolve(__dirname, rel), 'utf8').split('\n');
            lines.forEach((line, i) => {
                if (/BigHeadView|BattleViewMode|toggleBattleViewMode|\bangled\b/.test(line)) hits.push(`${path.basename(rel)}:${i + 1}`);
            });
        }
        assert.equals(0, hits.length, '結算路徑出現視角分支：' + hits.join('、'));
    });

    return suite;
}
