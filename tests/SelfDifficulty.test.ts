/**
 * SelfDifficulty.test.ts — 自選難度規則層（純函式）與勝利獎勵、開戰略過戰力拉平的接線
 *
 * 鎖住：
 * - 功能關閉時一律回 null；hell 與不合法字串回 null。
 * - 倍數表（easy 0.7、normal 1、hard 1.3、nightmare 1.6）、取整（至少 1）、掉落機率乘倍數（夾在 chanceCap、倍數 1 原值回傳）。
 * - 勝利獎勵：糧草、黃金、武將經驗乘倍數；名聲、戰功不乘；敗與平手不乘；不帶欄位時與原本結果相同。
 * - 開戰：自選 nightmare 時略過戰力拉平；未自選仍拉平。
 *
 * Unity 對照：像玩家在選單挑難度，獎勵表乘一個係數，系統不再用玩家戰力去拉敵方倍率。
 */
import * as fs from 'fs';
import * as path from 'path';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EMPTY_AI_ADAPTIVE_STREAK } from '../assets/scripts/core/systems/AiAdaptiveDifficulty';
import { aiDifficultyEntryOf, parseAiDifficultyTable } from '../assets/scripts/core/systems/AiDifficultyTable';
import {
    resolveSelfDifficulty,
    selfDifficultyRewardMul,
    scaleRewardAmount,
    scaleLootChance,
} from '../assets/scripts/core/systems/SelfDifficulty';
import {
    BattleVictoryResultConfig,
    VictoryBattleResult,
    computeVictoryRewards,
    createSeededRandom,
} from '../assets/scripts/core/systems/BattleVictoryRewards';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { createGeneral, loadEnemyScale, playerPowerOfGeneral } from '../assets/scripts/battle/views/BattleSceneLoader';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.join(__dirname, '..');
const VICTORY_CFG_PATH = path.join(ROOT, 'assets', 'resources', 'data', 'battle-victory-result.json');
const DIFFICULTY_PATH = path.join(ROOT, 'assets', 'resources', 'data', 'ai-difficulty.json');
const ENCOUNTER_ID = 'encounter-001';
const ENEMY_ID = 'lu-bu';

const victoryCfg = JSON.parse(fs.readFileSync(VICTORY_CFG_PATH, 'utf8')) as BattleVictoryResultConfig;

function winResult(over: Partial<VictoryBattleResult> = {}): VictoryBattleResult {
    return {
        outcome: 'win',
        participants: [
            { generalId: 'g_main', role: 'commander', level: 3, expInLevel: 5 },
            { generalId: 'g_sub', role: 'deployed', level: 1, expInLevel: 0 },
        ],
        mvpGeneralId: 'g_main',
        ourAvgLevel: 10,
        enemyAvgLevel: 12,
        lostTroopsRate: 0.3,
        commanderAlive: true,
        roundsUsedRatio: 0.5,
        generalsFallen: 0,
        enemyCommandersSlain: 1,
        ...over,
    };
}

function foodOf(r: ReturnType<typeof computeVictoryRewards>): number {
    return r.loot.find((l) => l.kind === 'currency' && l.id === 'food')?.qty ?? -1;
}

function goldOf(r: ReturnType<typeof computeVictoryRewards>): number {
    return r.loot.find((l) => l.kind === 'currency' && l.id === 'gold')?.qty ?? -1;
}

function veteranPlayer(): GeneralUnit {
    return new GeneralUnit({
        id: 'zhang-fei', name: 'zhang-fei', faction: Faction.Player, hp: 1000, maxSp: 100, initialSp: 0,
        str: 100, int: 60, lea: 80, pol: 40, cha: 60, luk: 60, tacticSlots: [],
        rebirthCount: 8,
    });
}

export function createSelfDifficultySuite(): TestSuite {
    const suite = new TestSuite('SelfDifficulty (自選難度規則層 與 獎勵／拉平接線)');

    // ---------- 開關與解析 ----------
    suite.test('功能關閉（預設）時一律回 null', () => {
        assert.equals(null, resolveSelfDifficulty('nightmare'));
        assert.equals(null, resolveSelfDifficulty('easy', false));
        assert.equals(null, resolveSelfDifficulty(undefined));
    });

    suite.test('功能開啟時：四個可自選難度原樣回傳；hell、空字串、大寫、非字串回 null', () => {
        assert.equals('easy', resolveSelfDifficulty('easy', true));
        assert.equals('normal', resolveSelfDifficulty('normal', true));
        assert.equals('hard', resolveSelfDifficulty('hard', true));
        assert.equals('nightmare', resolveSelfDifficulty('nightmare', true));
        assert.equals(null, resolveSelfDifficulty('hell', true));
        assert.equals(null, resolveSelfDifficulty('', true));
        assert.equals(null, resolveSelfDifficulty('Nightmare', true));
        assert.equals(null, resolveSelfDifficulty(null, true));
    });

    // ---------- 倍數與取整 ----------
    suite.test('獎勵倍數：null→1、easy 0.7、normal 1、hard 1.3、nightmare 1.6', () => {
        assert.equals(1, selfDifficultyRewardMul(null));
        assert.equals(0.7, selfDifficultyRewardMul('easy'));
        assert.equals(1, selfDifficultyRewardMul('normal'));
        assert.equals(1.3, selfDifficultyRewardMul('hard'));
        assert.equals(1.6, selfDifficultyRewardMul('nightmare'));
    });

    suite.test('取整：Math.round，原值大於 0 時至少 1；原值 0 或倍數 1 時原值回傳', () => {
        assert.equals(160, scaleRewardAmount(100, 1.6));
        assert.equals(7, scaleRewardAmount(10, 0.7));
        assert.equals(4, scaleRewardAmount(3, 1.3));
        assert.equals(1, scaleRewardAmount(1, 0.7));
        assert.equals(0, scaleRewardAmount(0, 1.6));
        assert.equals(37, scaleRewardAmount(37, 1));
    });

    suite.test('掉落機率：倍數 1 原值回傳（連上限都不動）；乘倍數後夾在 0～chanceCap', () => {
        assert.equals(0.9, scaleLootChance(0.9, 1, 0.5));
        assert.inRange(scaleLootChance(0.3, 1.6, 0.5), 0.479, 0.481);
        assert.equals(0.5, scaleLootChance(0.4, 1.6, 0.5));
        assert.equals(0, scaleLootChance(0, 1.6, 0.5));
        assert.inRange(scaleLootChance(0.2, 0.7, 0.5), 0.139, 0.141);
    });

    // ---------- 勝利獎勵 ----------
    suite.test('不帶 selfDifficulty 或帶 normal：獎勵與原本完全相同（同 seed）', () => {
        for (const seed of [1, 7, 42]) {
            const base = computeVictoryRewards(winResult(), victoryCfg, { seed });
            const none = computeVictoryRewards(winResult(), victoryCfg, { seed, selfDifficulty: null });
            const normal = computeVictoryRewards(winResult(), victoryCfg, { seed, selfDifficulty: 'normal' });
            assert.equals(JSON.stringify(base), JSON.stringify(none));
            assert.equals(JSON.stringify(base), JSON.stringify(normal));
        }
    });

    suite.test('nightmare：糧草、黃金、武將經驗乘 1.6；名聲與天下影響不乘', () => {
        const base = computeVictoryRewards(winResult(), victoryCfg, { seed: 5 });
        const nm = computeVictoryRewards(winResult(), victoryCfg, { seed: 5, selfDifficulty: 'nightmare' });
        assert.equals(scaleRewardAmount(foodOf(base), 1.6), foodOf(nm));
        assert.equals(scaleRewardAmount(goldOf(base), 1.6), goldOf(nm));
        assert.equals(scaleRewardAmount(base.exp[0].gained, 1.6), nm.exp[0].gained);
        assert.equals(base.exp[1].gained > 0 ? scaleRewardAmount(base.exp[1].gained, 1.6) : 0, nm.exp[1].gained);
        assert.equals(base.prestige.fame, nm.prestige.fame);
        assert.equals(base.prestige.worldInfluence, nm.prestige.worldInfluence);
        assert.equals(base.stars, nm.stars);
    });

    suite.test('easy：糧草、黃金乘 0.7（取整、至少 1）', () => {
        const base = computeVictoryRewards(winResult(), victoryCfg, { seed: 5 });
        const easy = computeVictoryRewards(winResult(), victoryCfg, { seed: 5, selfDifficulty: 'easy' });
        assert.equals(scaleRewardAmount(foodOf(base), 0.7), foodOf(easy));
        assert.equals(scaleRewardAmount(goldOf(base), 0.7), goldOf(easy));
    });

    suite.test('掉落只乘機率：固定亂數 0.3 下，nightmare 掉落是原本掉落的超集、數量相同', () => {
        // 固定亂數：機率變高只會多掉、不會少掉；數量公式不變，同一值得同一數量
        const base = computeVictoryRewards(winResult(), victoryCfg, { random: () => 0.3 });
        const nm = computeVictoryRewards(winResult(), victoryCfg, { random: () => 0.3, selfDifficulty: 'nightmare' });
        const baseItems = base.loot.filter((l) => l.kind !== 'currency');
        const nmItems = nm.loot.filter((l) => l.kind !== 'currency');
        for (const drop of baseItems) {
            assert.isTrue(nmItems.some((d) => d.id === drop.id && d.qty === drop.qty));
        }
        assert.isTrue(nmItems.length >= baseItems.length);
    });

    suite.test('敗與平手不乘：自選 nightmare 的敗戰獎勵與原本相同', () => {
        for (const outcome of ['loss', 'draw'] as const) {
            const r = winResult({ outcome });
            const base = computeVictoryRewards(r, victoryCfg, { seed: 3 });
            const nm = computeVictoryRewards(r, victoryCfg, { seed: 3, selfDifficulty: 'nightmare' });
            assert.equals(JSON.stringify(base), JSON.stringify(nm));
        }
    });

    // ---------- 開戰：拉平 ----------
    suite.test('自選 nightmare：開戰略過戰力拉平，敵方倍率就是難度表的 1.6', async () => {
        services().initialize();
        const { table } = parseAiDifficultyTable(JSON.parse(fs.readFileSync(DIFFICULTY_PATH, 'utf8')));
        const nightmareScale = aiDifficultyEntryOf(table!, 'nightmare').statScale;
        const playerPower = playerPowerOfGeneral(veteranPlayer());
        // 自選時 playerPower 傳 null（與 BattleScene 的接線一致）
        const setting = await loadEnemyScale(ENCOUNTER_ID, 'nightmare', EMPTY_AI_ADAPTIVE_STREAK, null, ENEMY_ID);
        assert.equals(nightmareScale, setting!.difficulty.statScale);
        // 對照：同樣的玩家戰力若傳進來，倍率會被拉回邊界（證明拉平確實存在、自選才略過）
        const leveled = await loadEnemyScale(ENCOUNTER_ID, 'nightmare', EMPTY_AI_ADAPTIVE_STREAK, playerPower, ENEMY_ID);
        assert.isTrue(Math.abs(leveled!.difficulty.statScale - nightmareScale) > 1e-6);
        const enemy = await createGeneral(ENEMY_ID, Faction.Enemy, setting);
        assert.isTrue(enemy !== null && enemy !== undefined);
    });

    suite.test('未自選：仍然拉平（playerPower 有傳就會把倍率拉回邊界）', async () => {
        services().initialize();
        const playerPower = playerPowerOfGeneral(veteranPlayer());
        const setting = await loadEnemyScale(ENCOUNTER_ID, 'normal', EMPTY_AI_ADAPTIVE_STREAK, playerPower, ENEMY_ID);
        assert.isTrue(Math.abs(setting!.difficulty.statScale - 1.0) > 1e-6);
    });

    return suite;
}
