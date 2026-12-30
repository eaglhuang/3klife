/**
 * AiEnemyUltimateFlow.test.ts — 敵方奧義施放接進真實回合流程（AIS-07）
 *
 * 用 BattleController 真實的「玩家階段 → 敵方階段 → 收尾」跑回合，並監聽 GeneralSkillUsed，
 * 確認奧義來源（SkillSourceType.Ultimate）的施放次數：
 * - EASY（canUseUltimate=false）：條件成立也不施放。
 * - NORMAL（MEDIUM）：SP 滿、玩家存活 4 支 > 3 時施放一次。
 * - NORMAL：玩家存活 3 支（邊界不成立）不施放。
 * - NORMAL：奧義槽未解鎖時不施放。
 *
 * 注意：敵方 SP 滿時，既有的戰法選技會照常觸發並把 SP 歸零，所以 SP 數值不能當成「有沒有放奧義」的依據。
 *
 * Unity 對照：像 PlayMode 跑完一整個回合，數 AI 的 Ability 實際 Cast 了幾次，而不是只測條件函式。
 */
import * as fs from 'fs';
import * as path from 'path';
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { aiDifficultyEntryOf, parseAiDifficultyTable, type AiDifficultyEntry } from '../assets/scripts/core/systems/AiDifficultyTable';
import { SkillSourceType, UltimateEffectFamily } from '../assets/scripts/shared/SkillRuntimeContract';
import { seedUltimateDataForHeadless } from '../assets/scripts/battle/views/BattleSceneLoader';
import { TestSuite, assert } from './TestRunner';

const DIFFICULTY_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'ai-difficulty.json');
const TEST_BATTLE_SKILL_ID = 'cao-cao-tactics';
const TEST_ULTIMATE_ID = 'test-ultimate';
/** 玩家兵放的格子（避開武將所在的 lane 2） */
const PLAYER_TROOP_LANES = [0, 1, 3, 4];

function tableEntry(difficulty: 'easy' | 'normal' | 'hard'): AiDifficultyEntry {
    const { table, errors } = parseAiDifficultyTable(JSON.parse(fs.readFileSync(DIFFICULTY_PATH, 'utf8')));
    assert.equals(0, errors.length);
    return aiDifficultyEntryOf(table!, difficulty);
}

function general(id: string, faction: Faction, withUltimate: boolean, unlockReincarnation = 1): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 100, str: 60, int: 90, lea: 90,
        skillId: TEST_BATTLE_SKILL_ID, battlePrimarySkillId: TEST_BATTLE_SKILL_ID, tacticSlots: [],
        ultimateSlots: withUltimate ? [{ slot: 1, ultimateId: TEST_ULTIMATE_ID, unlockReincarnation }] : [],
        rebirthCount: 1,
    });
}

function playerTroop(lane: number): TroopUnit {
    const unit = new TroopUnit(`p-troop-${lane}`, TroopType.Infantry, Faction.Player, {
        hp: 100000, attack: 1, defense: 1, moveRange: 0, attackRange: 0,
    });
    unit.moveTo(lane, 1);
    return unit;
}

/** 建立戰場：敵方帶奧義、SP 滿；玩家兵取 PLAYER_TROOP_LANES 前 playerTroopCount 格 */
function enemyTroop(lane: number): TroopUnit {
    const unit = new TroopUnit(`e-troop-${lane}`, TroopType.Infantry, Faction.Enemy, {
        hp: 100000, attack: 1, defense: 1, moveRange: 0, attackRange: 0,
    });
    unit.moveTo(lane, 6);
    return unit;
}

function battle(entry: AiDifficultyEntry, playerTroopCount: number, unlockReincarnation = 1): { ctrl: BattleController; enemy: GeneralUnit; playerTroops: TroopUnit[] } {
    services().initialize();
    services().session.setRandomSource(() => 0.99);
    const enemy = general('e', Faction.Enemy, true, unlockReincarnation);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player, false), enemy);
    ctrl.configureAiDifficulty(entry);
    ctrl.placeGeneralOnBoard(2, 2);
    enemy.currentSp = enemy.maxSp;
    const playerTroops = PLAYER_TROOP_LANES.slice(0, playerTroopCount).map(playerTroop);
    playerTroops.forEach(unit => ctrl.state.addUnit(unit));
    return { ctrl, enemy, playerTroops };
}

/** 跑一個完整回合，回傳期間敵方奧義施放次數 */
function runTurnCountingEnemyUltimates(ctrl: BattleController): number {
    let casts = 0;
    const off = services().event.on(EVENT_NAMES.GeneralSkillUsed, (data?: { faction?: Faction; sourceType?: SkillSourceType }) => {
        if (data?.faction === Faction.Enemy && data.sourceType === SkillSourceType.Ultimate) casts++;
    });
    (ctrl as unknown as { turnManager: { enemyFood: number } }).turnManager.enemyFood = 100000;
    ctrl.resolvePlayerTurn();
    ctrl.resolveEnemyTurn();
    ctrl.finalizeEnemyTurn();
    off();
    return casts;
}

export function createAiEnemyUltimateFlowSuite(): TestSuite {
    const suite = new TestSuite('AiEnemyUltimateFlow (敵方奧義接進回合流程 AIS-07)');

    suite.test('EASY 難度表 canUseUltimate=false：條件成立也不施放', () => {
        const { ctrl } = battle(tableEntry('easy'), 4);
        assert.equals(null, ctrl.chooseEnemyUltimate());
        assert.equals(0, runTurnCountingEnemyUltimates(ctrl));
    });

    suite.test('NORMAL（MEDIUM）：SP 滿、玩家存活 4 支 > 3，敵方階段施放一次奧義', () => {
        const { ctrl } = battle(tableEntry('normal'), 4);
        assert.isTrue(ctrl.chooseEnemyUltimate() !== null);
        assert.equals(1, runTurnCountingEnemyUltimates(ctrl));
    });

    suite.test('敵方奧義施放的 GeneralSkillUsed 帶 ultimateId（奧義 id，供奧義音效覆蓋查表；非戰法 skillId）', () => {
        const { ctrl } = battle(tableEntry('normal'), 4);
        const seen: Array<{ ultimateId?: string | null; skillId?: string }> = [];
        const off = services().event.on(EVENT_NAMES.GeneralSkillUsed, (data?: { faction?: Faction; sourceType?: SkillSourceType; ultimateId?: string | null; skillId?: string }) => {
            if (data?.faction === Faction.Enemy && data.sourceType === SkillSourceType.Ultimate) seen.push({ ultimateId: data.ultimateId, skillId: data.skillId });
        });
        (ctrl as unknown as { turnManager: { enemyFood: number } }).turnManager.enemyFood = 100000;
        ctrl.resolvePlayerTurn();
        ctrl.resolveEnemyTurn();
        ctrl.finalizeEnemyTurn();
        off();
        assert.equals(1, seen.length);
        assert.equals(TEST_ULTIMATE_ID, seen[0].ultimateId ?? null);
        assert.equals(TEST_BATTLE_SKILL_ID, seen[0].skillId ?? null);
    });

    suite.test('NORMAL：玩家存活只有 3 支（邊界不成立），不施放', () => {
        const { ctrl } = battle(tableEntry('normal'), 3);
        assert.equals(null, ctrl.chooseEnemyUltimate());
        assert.equals(0, runTurnCountingEnemyUltimates(ctrl));
    });

    suite.test('HARD（HIGH）：兩支我方兵力 ≤ 敵將單次傷害即可擊殺 2，成立施放；只剩 1 支不放', () => {
        const { ctrl, playerTroops } = battle(tableEntry('hard'), 4);
        PLAYER_TROOP_LANES.forEach(lane => ctrl.state.addUnit(enemyTroop(lane)));
        playerTroops.forEach(unit => { unit.currentHp = 100000; });
        playerTroops[0].currentHp = 1;
        playerTroops[1].currentHp = 1;
        assert.isTrue(ctrl.chooseEnemyUltimate() !== null);
        playerTroops[1].currentHp = 100000;
        assert.equals(null, ctrl.chooseEnemyUltimate());
    });

    suite.test('NORMAL（MEDIUM）：奧義槽未解鎖（需 5 轉）時不施放', () => {
        const { ctrl } = battle(tableEntry('normal'), 4, 5);
        assert.equals(null, ctrl.chooseEnemyUltimate());
        assert.equals(0, runTurnCountingEnemyUltimates(ctrl));
    });

    suite.test('NORMAL + 敵將定點家族（SingleExecute）：沒有最優擊殺時不施放（ULT-13）', () => {
        seedUltimateDataForHeadless([{ id: TEST_ULTIMATE_ID, name: 'test', slot: 1, unlockReincarnation: 1, ultimateFamily: UltimateEffectFamily.SingleExecute }], {});
        try {
            const { ctrl } = battle(tableEntry('normal'), 4);
            assert.equals(0, runTurnCountingEnemyUltimates(ctrl));
        } finally {
            seedUltimateDataForHeadless([], {});
        }
    });

    suite.test('NORMAL + 敵將定點家族（SingleExecute）：有可斬殺的玩家兵時施放一次（ULT-13）', () => {
        seedUltimateDataForHeadless([{ id: TEST_ULTIMATE_ID, name: 'test', slot: 1, unlockReincarnation: 1, ultimateFamily: UltimateEffectFamily.SingleExecute }], {});
        try {
            const { ctrl, playerTroops } = battle(tableEntry('normal'), 4);
            playerTroops[0].currentHp = 1;
            assert.equals(1, runTurnCountingEnemyUltimates(ctrl));
        } finally {
            seedUltimateDataForHeadless([], {});
        }
    });

    return suite;
}
