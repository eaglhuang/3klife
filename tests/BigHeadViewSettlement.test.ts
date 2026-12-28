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

/** 一場 BattleController 多回合戰鬥（種子由 session 亂數源提供）；回傳戰果欄位 */
function controllerBattle(view: BattleViewMode, seed: string): Record<string, unknown> {
    const mode = pressViewButton(view);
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
    for (let i = 0; i < 12; i++) ctrl.advanceTurn();
    const units = Array.from(ctrl.state.units.values())
        .map((u) => `${u.id}@${u.lane},${u.depth}:${u.currentHp}`)
        .sort();
    return {
        turn: services().battle.getSnapshot().turn,
        units,
        playerGeneralHp: playerGeneral.currentHp,
        enemyGeneralHp: enemyGeneral.currentHp,
        playerSp: playerGeneral.currentSp,
        enemySp: enemyGeneral.currentSp,
        _viewAfterPress: mode, // 只記錄，不參與比對
    };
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
        assert.isTrue(Number(front.turn) >= 12, '應已推進 12 回合：' + JSON.stringify(front));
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
