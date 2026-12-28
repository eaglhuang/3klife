/**
 * BigHeadViewSettlement.test.ts — 直屏大頭版：同一組亂數下，兩種視角（正面大頭／斜角）結算結果必須完全相同。
 * 只跑結算純邏輯（不經渲染、不建節點）。視角只是畫面狀態，結算函式不收視角參數；這裡用同一顆種子各跑一場，逐欄比對。
 * 兩條：(1) 極速決戰／自動結算純函式（BattleAutoResolve）；(2) BattleController 多回合戰鬥（兵力、主將血、精力、回合數）。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { DeterministicRngSession } from '../assets/scripts/shared/foundation/DeterministicRng';
import {
    autoResolveOutcome, quickResolveOutcome, type AutoResolveSide,
} from '../assets/scripts/battle/runtime/BattleAutoResolve';
import { toggleBattleViewMode, type BattleViewMode } from '../assets/scripts/battle/shared/BigHeadViewMode';
import { TestSuite, assert } from './TestRunner';

const SEED = '0123456789abcdef'.repeat(4);
const OTHER_SEED = 'fedcba9876543210'.repeat(4);
const VIEWS: readonly BattleViewMode[] = ['front', 'angled'];
/** 多回合比對的回合上限（打滿即停；分出勝負也提前停） */
const MAX_TURNS = 12;

/** 按一下視角（開關開、非演出中）：只改畫面狀態，不碰結算 */
function pressViewButton(mode: BattleViewMode): BattleViewMode {
    return toggleBattleViewMode(mode, { enabled: true, busy: false });
}

function seededRandom(seed: string): () => number {
    const rng = new DeterministicRngSession(seed);
    return () => rng.nextUint32('battle') / 4294967296;
}

function sides(): { player: AutoResolveSide; enemy: AutoResolveSide } {
    return {
        player: { general: { name: '關羽', str: 95, int: 75, lea: 95, currentHp: 900, maxHp: 1000 }, troops: [{ currentHp: 300, attack: 40, type: 'cavalry' }], fortressHp: 500 },
        enemy: { general: { name: '華雄', str: 90, int: 40, lea: 80, currentHp: 1000, maxHp: 1000 }, troops: [{ currentHp: 320, attack: 38, type: 'infantry' }], fortressHp: 500 },
    };
}

/** 一場純函式結算：回傳結果欄位（不含視角） */
function pureSettlement(view: BattleViewMode, seed: string): Record<string, unknown> {
    const mode = pressViewButton(view);
    const { player, enemy } = sides();
    const quick = quickResolveOutcome(player, enemy, seededRandom(seed));
    const auto = autoResolveOutcome(player, enemy, seededRandom(seed));
    return {
        quickResult: quick.result,
        quickPlayerPower: quick.playerPower,
        quickEnemyPower: quick.enemyPower,
        quickSpotlights: quick.spotlights,
        quickReportLines: quick.reportLines,
        autoResult: auto.result,
        autoPlayerPower: auto.playerPower,
        autoEnemyPower: auto.enemyPower,
        _viewAfterPress: mode, // 只記錄，不參與比對
    };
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

/** 每回合紀錄：回合數、亂數抽樣累計次數、兵力、主將血、精力、本回合結果 */
function turnRecord(
    ctrl: BattleController, playerGeneral: GeneralUnit, enemyGeneral: GeneralUnit, draws: number, result: string,
): Record<string, unknown> {
    return {
        turn: services().battle.getSnapshot().turn,
        draws,
        result,
        units: Array.from(ctrl.state.units.values())
            .map((u) => `${u.id}@${u.lane},${u.depth}:${u.currentHp}`)
            .sort(),
        playerGeneralHp: playerGeneral.currentHp,
        enemyGeneralHp: enemyGeneral.currentHp,
        playerSp: playerGeneral.currentSp,
        enemySp: enemyGeneral.currentSp,
    };
}

/** 一場 BattleController 多回合戰鬥（種子由 session 亂數源提供）；回傳戰果欄位與逐回合紀錄 */
function controllerBattle(view: BattleViewMode, seed: string): Record<string, unknown> {
    const mode = pressViewButton(view);
    services().initialize();
    const rng = new DeterministicRngSession(seed);
    let draws = 0;
    services().session.setRandomSource(() => {
        draws += 1;
        return rng.nextUint32('battle') / 4294967296;
    });
    const playerGeneral = createGeneral('guan-yu', Faction.Player, 'guan-yu-slash');
    const enemyGeneral = createGeneral('sima-yi', Faction.Enemy, 'sima-yi-shadow');
    const ctrl = new BattleController();
    ctrl.initBattle(playerGeneral, enemyGeneral);
    ctrl.state.addUnit(createTroop('p-1', Faction.Player, 0, 1));
    ctrl.state.addUnit(createTroop('p-2', Faction.Player, 2, 1));
    ctrl.state.addUnit(createTroop('e-1', Faction.Enemy, 0, 5));
    ctrl.state.addUnit(createTroop('e-2', Faction.Enemy, 2, 5));
    // 每回合的正確呼叫順序：advanceTurn 之後必須接 finalizeAdvanceTurn（否則回合數不推進）
    // 結束條件：打滿 MAX_TURNS 回合，或分出勝負（result 已定，之後不再推進，不補記錄）
    const trace: Record<string, unknown>[] = [];
    let result: string = 'ongoing';
    for (let i = 0; i < MAX_TURNS && result === 'ongoing'; i++) {
        ctrl.advanceTurn();
        result = ctrl.finalizeAdvanceTurn();
        trace.push(turnRecord(ctrl, playerGeneral, enemyGeneral, draws, result));
    }
    const last = trace[trace.length - 1];
    return {
        turn: last.turn,
        endTurn: last.turn,
        result,
        turnsPlayed: trace.length,
        playerTroops: aliveTroops(ctrl, Faction.Player),
        enemyTroops: aliveTroops(ctrl, Faction.Enemy),
        units: last.units,
        playerGeneralHp: last.playerGeneralHp,
        enemyGeneralHp: last.enemyGeneralHp,
        playerSp: last.playerSp,
        enemySp: last.enemySp,
        draws,
        trace,
        _viewAfterPress: mode, // 只記錄，不參與比對
    };
}

/** 場上還活著的兵（不含主將）數 */
function aliveTroops(ctrl: BattleController, faction: Faction): number {
    return Array.from(ctrl.state.units.values())
        .filter((u) => u.faction === faction && !u.isDead()).length;
}

/** 回傳兩段逐回合紀錄第一個不同的回合索引（0 起算），全部相同回 -1 */
function firstDivergentTurn(a: unknown[], b: unknown[]): number {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
        if (JSON.stringify(a[i] ?? null) !== JSON.stringify(b[i] ?? null)) return i;
    }
    return -1;
}

/** 20 組種子：第 i 組 = 兩位十六進位重複 32 次（64 字元小寫 hex） */
function seedList(count: number): string[] {
    return Array.from({ length: count }, (_, i) => i.toString(16).padStart(2, '0').repeat(32));
}

/** 去掉只供記錄的視角欄位，剩下的才是結算結果 */
function settlementFields(o: Record<string, unknown>): string {
    const copy: Record<string, unknown> = { ...o };
    delete copy._viewAfterPress;
    return JSON.stringify(copy);
}

export function createBigHeadViewSettlementSuite(): TestSuite {
    const suite = new TestSuite('BigHeadViewSettlement (同亂數兩視角結算一致)');

    suite.test('純函式結算（極速決戰＋自動結算）：同一種子，正面大頭與斜角結果逐欄相同', () => {
        const [front, angled] = VIEWS.map((v) => pureSettlement(v, SEED));
        assert.equals(settlementFields(angled), settlementFields(front));
        assert.isTrue(typeof front.quickResult === 'string' && typeof front.autoResult === 'string', '結果欄位應有值');
    });

    suite.test('純函式結算：換另一組種子，兩視角仍一致（結果確實隨種子變，不是常數）', () => {
        const a = pureSettlement('front' as BattleViewMode, OTHER_SEED);
        const b = pureSettlement('angled' as BattleViewMode, OTHER_SEED);
        assert.equals(settlementFields(b), settlementFields(a));
        assert.isFalse(settlementFields(pureSettlement('front', SEED)) === settlementFields(a), '不同種子應得到不同的力量數值');
    });

    suite.test('BattleController 多回合戰鬥：同一種子，正面大頭與斜角的兵力、主將血、精力、回合數逐欄相同', () => {
        const [front, angled] = VIEWS.map((v) => controllerBattle(v, SEED));
        assert.equals(settlementFields(angled), settlementFields(front));
        assert.isTrue(front.result !== 'ongoing' || front.turnsPlayed === MAX_TURNS, '應打滿 12 回合或已分出勝負：' + JSON.stringify(front));
    });

    suite.test('BattleController 多回合戰鬥 × 20 組種子：每組打滿 12 回合或分出勝負為止；兩視角的結束回合、勝負、兵數與逐回合紀錄全部一致；打滿 12 回合的組數 ≥ 10', () => {
        const report: string[] = [];
        const distribution: string[] = [];
        let fullTwelve = 0;
        let decided = 0;
        for (const seed of seedList(20)) {
            const front = controllerBattle('front', seed);
            const angled = controllerBattle('angled', seed);
            const label = seed.slice(0, 4);
            const mismatch: string[] = [];
            for (const key of ['endTurn', 'result', 'turnsPlayed', 'playerTroops', 'enemyTroops'] as const) {
                if (JSON.stringify(front[key]) !== JSON.stringify(angled[key])) {
                    mismatch.push(`${key} ${String(front[key])}/${String(angled[key])}`);
                }
            }
            const d = firstDivergentTurn(front.trace as unknown[], angled.trace as unknown[]);
            if (d >= 0) mismatch.push(`第 ${d + 1} 回合不同`);
            if (mismatch.length > 0) report.push(`${label}: ${mismatch.join('、')}`);

            const isFull = front.result === 'ongoing' && front.turnsPlayed === MAX_TURNS;
            if (isFull) fullTwelve += 1;
            else decided += 1;
            distribution.push(`${label}:${isFull ? '滿12' : String(front.result) + '@' + String(front.endTurn)}`);
        }
        assert.isTrue(report.length === 0, '兩視角不一致的種子：' + report.join('；'));
        assert.isTrue(
            fullTwelve >= 10,
            `打滿 12 回合的組數 ${fullTwelve}（分勝負 ${decided}），應 ≥ 10；分布：${distribution.join(' ')}`,
        );
    });

    suite.test('BattleController：戰鬥確實有結算（至少一方兵力或主將血有減少）', () => {
        const run = controllerBattle('front', SEED);
        const fixed = (run.units as string[]).filter((s) => /^(p|e)-\d@/.test(s));
        const hpLeft = fixed.map((s) => Number(s.split(':').pop()));
        const anyHurt = hpLeft.some((hp) => hp < 120) || Number(run.playerGeneralHp) < 1000 || Number(run.enemyGeneralHp) < 1000;
        assert.isTrue(anyHurt, '12 回合後應有人受傷，否則這條比對沒有意義');
    });

    return suite;
}
