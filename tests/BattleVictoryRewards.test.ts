// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §4、實作卡 PROG-2-11473
/**
 * BattleVictoryRewards.test.ts — 勝利結算獎勵純邏輯：星數、經驗與升級、戰利品（亂數可注入）、名聲與天下影響。
 * 數值全以 battle-victory-result.json 為準；本測試只驗邏輯，不寫死數值表。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    BattleVictoryResultConfig,
    VictoryBattleResult,
    computeVictoryRewards,
    createSeededRandom,
    expToNextLevel,
} from '../assets/scripts/core/systems/BattleVictoryRewards';

const ROOT = join(__dirname, '..');
const baseCfg = JSON.parse(readFileSync(join(ROOT, 'assets', 'resources', 'data', 'battle-victory-result.json'), 'utf8')) as BattleVictoryResultConfig;

function cloneCfg(): BattleVictoryResultConfig {
    return JSON.parse(JSON.stringify(baseCfg)) as BattleVictoryResultConfig;
}

/** 預設：三星全滿、主將單人出戰、敵我均等級 */
function winResult(over: Partial<VictoryBattleResult> = {}): VictoryBattleResult {
    return {
        outcome: 'win',
        participants: [{ generalId: 'g_main', role: 'commander', level: 1, expInLevel: 0 }],
        ourAvgLevel: 10,
        enemyAvgLevel: 10,
        lostTroopsRate: 0.3,
        commanderAlive: true,
        roundsUsedRatio: 0.5,
        generalsFallen: 0,
        ...over,
    };
}

export function createBattleVictoryRewardsSuite(): TestSuite {
    const suite = new TestSuite('BattleVictoryRewards (勝利結算獎勵純邏輯)');

    // ---------- 星數 ----------
    suite.test('星數：三條件全達成得 3 星，starChecks 三筆皆 met', () => {
        const r = computeVictoryRewards(winResult(), baseCfg);
        assert.equals(3, r.stars);
        assert.equals('1,2,3', r.starChecks.map((c) => c.star).join(','));
        assert.isTrue(r.starChecks.every((c) => c.met));
    });

    suite.test('星數：勝利但戰損過四成 → 只有 1 星（第 2 星不成立，第 3 星不連續計）', () => {
        const r = computeVictoryRewards(winResult({ lostTroopsRate: 0.5 }), baseCfg);
        assert.equals(1, r.stars);
    });

    suite.test('星數：主將陣亡 → 2 星以上不成立', () => {
        const r = computeVictoryRewards(winResult({ commanderAlive: false }), baseCfg);
        assert.equals(1, r.stars);
    });

    suite.test('星數：回合超過六成 → 停在 2 星', () => {
        const r = computeVictoryRewards(winResult({ roundsUsedRatio: 0.9 }), baseCfg);
        assert.equals(2, r.stars);
        assert.isFalse(r.starChecks[2].met);
    });

    suite.test('星數：有武將陣亡 → 停在 2 星', () => {
        const r = computeVictoryRewards(winResult({ generalsFallen: 1 }), baseCfg);
        assert.equals(2, r.stars);
    });

    suite.test('星數：極速決戰（缺回合比與陣亡數）最高 2 星', () => {
        const r = computeVictoryRewards(winResult({ roundsUsedRatio: undefined, generalsFallen: undefined }), baseCfg);
        assert.equals(2, r.stars);
    });

    suite.test('星數：缺戰損率或主將存活欄位時第 2 星不可得', () => {
        const noLoss = computeVictoryRewards(winResult({ lostTroopsRate: undefined }), baseCfg);
        assert.equals(1, noLoss.stars);
        const noAlive = computeVictoryRewards(winResult({ commanderAlive: undefined }), baseCfg);
        assert.equals(1, noAlive.stars);
    });

    suite.test('星數：平手與敗北一律 0 星', () => {
        assert.equals(0, computeVictoryRewards(winResult({ outcome: 'draw' }), baseCfg).stars);
        assert.equals(0, computeVictoryRewards(winResult({ outcome: 'loss' }), baseCfg).stars);
        assert.equals(0, baseCfg.stars.retreatOrDrawMaxStars);
    });

    // ---------- 經驗 ----------
    suite.test('經驗：主將 3 星、非首功、敵我同級 → 40 × 1.5 = 60', () => {
        const r = computeVictoryRewards(winResult(), baseCfg);
        assert.equals(60, r.exp[0].gained);
        assert.equals(false, r.exp[0].mvp);
    });

    suite.test('經驗：出戰武將（70%）、首功（+25%）、2 星（×1.2）、敵強 +5 級（×1.2）→ 50', () => {
        const r = computeVictoryRewards(winResult({
            participants: [{ generalId: 'g_dep', role: 'deployed', level: 1, expInLevel: 0 }],
            mvpGeneralId: 'g_dep',
            ourAvgLevel: 10,
            enemyAvgLevel: 15,
            roundsUsedRatio: 0.9,
        }), baseCfg);
        assert.equals(2, r.stars);
        assert.equals(50, r.exp[0].gained);
        assert.isTrue(r.exp[0].mvp);
    });

    suite.test('經驗：敵強倍率截在 70%～140%', () => {
        const high = computeVictoryRewards(winResult({
            participants: [{ generalId: 'g_r', role: 'reserve', level: 1, expInLevel: 0 }],
            ourAvgLevel: 10, enemyAvgLevel: 60,
        }), baseCfg);
        // 預設為 3 星（×1.5）：40 × 1.5 × 0.3（預備）× 1.4（敵強截頂）= 25.2 → 25
        assert.equals(Math.round(40 * 1.5 * 0.3 * 1.4), high.exp[0].gained);
        const low = computeVictoryRewards(winResult({
            participants: [{ generalId: 'g_r', role: 'reserve', level: 1, expInLevel: 0 }],
            ourAvgLevel: 60, enemyAvgLevel: 10,
        }), baseCfg);
        assert.equals(Math.round(40 * 1.5 * 0.3 * 0.7), low.exp[0].gained);
    });

    suite.test('經驗：單將上限截斷（perGeneralCap）', () => {
        const cfg = cloneCfg();
        cfg.exp.perGeneralCap = 30;
        const r = computeVictoryRewards(winResult(), cfg);
        assert.equals(30, r.exp[0].gained);
    });

    suite.test('經驗：非勝利沿用 baseByOutcome（平 15、敗 10），無星倍率', () => {
        const draw = computeVictoryRewards(winResult({ outcome: 'draw' }), baseCfg);
        assert.equals(15, draw.exp[0].gained);
        const loss = computeVictoryRewards(winResult({ outcome: 'loss' }), baseCfg);
        assert.equals(10, loss.exp[0].gained);
    });

    suite.test('等級曲線：expToNext(1)=96、單調遞增、最高級可算', () => {
        assert.equals(96, expToNextLevel(baseCfg, 1));
        for (let L = 1; L < baseCfg.exp.levelCurve.maxLevel; L++) {
            assert.isTrue(expToNextLevel(baseCfg, L + 1) > expToNextLevel(baseCfg, L));
        }
    });

    suite.test('升級：經驗溢出時升級並保留餘數', () => {
        const r = computeVictoryRewards(winResult({
            participants: [{ generalId: 'g_main', role: 'commander', level: 1, expInLevel: 80 }],
        }), baseCfg);
        const e = r.exp[0];
        // 80 + 60 = 140 ≥ 96 → Lv2，餘 44
        assert.isTrue(e.levelUp);
        assert.equals(1, e.levelBefore);
        assert.equals(2, e.levelAfter);
        assert.equals(44, e.expAfter);
        assert.equals(expToNextLevel(baseCfg, 2), e.expToNext as number);
        assert.isFalse(e.nearLevelUp);
        assert.equals(null, e.expNeeded);
    });

    suite.test('再 N 經驗升級：未升級且差距落在 15% 內時顯示', () => {
        // 戰損 0.5 → 只有 1 星，經驗 40；50 + 40 = 90 < 96，差 6 ≤ 96×15%
        const r = computeVictoryRewards(winResult({
            participants: [{ generalId: 'g_main', role: 'commander', level: 1, expInLevel: 50 }],
            lostTroopsRate: 0.5,
        }), baseCfg);
        const e = r.exp[0];
        assert.equals(1, r.stars);
        assert.isFalse(e.levelUp);
        assert.isTrue(e.nearLevelUp);
        assert.equals(6, e.expNeeded as number);
    });

    suite.test('經驗：未升級且差距大於 15% 時不顯示提示', () => {
        const r = computeVictoryRewards(winResult({
            participants: [{ generalId: 'g_main', role: 'commander', level: 1, expInLevel: 0 }],
        }), baseCfg);
        assert.isFalse(r.exp[0].nearLevelUp);
        assert.equals(null, r.exp[0].expNeeded);
    });

    suite.test('經驗：已達最高級不再升級、expToNext 為 null', () => {
        const max = baseCfg.exp.levelCurve.maxLevel;
        const r = computeVictoryRewards(winResult({
            participants: [{ generalId: 'g_main', role: 'commander', level: max, expInLevel: 0 }],
        }), baseCfg);
        assert.equals(max, r.exp[0].levelAfter);
        assert.isFalse(r.exp[0].levelUp);
        assert.equals(null, r.exp[0].expToNext);
    });

    // ---------- 戰利品 ----------
    suite.test('戰利品：勝利固定發糧草與黃金，擲骰全不中時只剩固定項', () => {
        const r = computeVictoryRewards(winResult(), baseCfg, { random: () => 0.999 });
        assert.equals(2, r.loot.length);
        assert.equals('food', r.loot[0].id);
        assert.equals(120, r.loot[0].qty);
        assert.equals('gold', r.loot[1].id);
        assert.equals(150, r.loot[1].qty);
    });

    suite.test('戰利品：亂數全命中時每項給最小數量；寶物為 treasure 類且 SSR 迸發', () => {
        const r = computeVictoryRewards(winResult(), baseCfg, { random: () => 0 });
        assert.equals(7, r.loot.length);
        const wood = r.loot.find((d) => d.id === 'ITEM_WOOD');
        assert.equals(1, wood!.qty);
        const treasure = r.loot.find((d) => d.id === 'ITEM_TREASURE');
        assert.equals('treasure', treasure!.kind);
        assert.equals('burst', treasure!.glow);
    });

    suite.test('戰利品：非勝利不擲骰也不給固定資源', () => {
        const r = computeVictoryRewards(winResult({ outcome: 'draw' }), baseCfg, { random: () => 0 });
        assert.equals(0, r.loot.length);
    });

    suite.test('戰利品：同 seed 結果完全相同；seed 不同可能不同但都合法', () => {
        const a = computeVictoryRewards(winResult(), baseCfg, { seed: 42 });
        const b = computeVictoryRewards(winResult(), baseCfg, { seed: 42 });
        assert.equals(JSON.stringify(a.loot), JSON.stringify(b.loot));
        const rnd = createSeededRandom(7);
        for (let i = 0; i < 200; i++) assert.inRange(rnd(), 0, 0.99999999);
    });

    suite.test('戰利品：星數只乘機率，單項上限 chanceCap 生效', () => {
        const cfg = cloneCfg();
        // ITEM_WOOD 原機率 0.35；把它改成 0.8，3 星 ×1.6 → 1.28，必須被截在 0.9
        cfg.loot.rolls[0].chance = 0.8;
        // 亂數 0.85 < 0.9 → 命中
        const hit = computeVictoryRewards(winResult(), cfg, { random: () => 0.85 });
        assert.isTrue(hit.loot.some((d) => d.id === 'ITEM_WOOD'));
        // 亂數 0.95 ≥ 0.9 → 未命中（若未截上限，1.28 會讓它命中）
        const miss = computeVictoryRewards(winResult(), cfg, { random: () => 0.95 });
        assert.isFalse(miss.loot.some((d) => d.id === 'ITEM_WOOD'));
    });

    suite.test('戰利品：超過可見格數的部分計入 lootOverflow', () => {
        const cfg = cloneCfg();
        cfg.loot.maxVisibleSlots = 3;
        const r = computeVictoryRewards(winResult(), cfg, { random: () => 0 });
        assert.equals(7, r.loot.length);
        assert.equals(4, r.lootOverflow);
    });

    // ---------- 聲望與天下影響 ----------
    suite.test('名聲：一般勝 15，每位斬敵將 +20', () => {
        const r = computeVictoryRewards(winResult({ enemyCommandersSlain: 2 }), baseCfg);
        assert.equals(55, r.prestige.fame);
    });

    suite.test('天下影響：勝 +1、奪城 +3 累加；上限 10', () => {
        const r = computeVictoryRewards(winResult({ cityCaptured: true }), baseCfg);
        assert.equals(4, r.prestige.worldInfluence);
        const boss = computeVictoryRewards(winResult({ bossOrInvasionWin: true, cityCaptured: true }), baseCfg);
        assert.equals(9, boss.prestige.worldInfluence);
        assert.equals(40, boss.prestige.fame);
        const cfg = cloneCfg();
        cfg.prestige.worldInfluence.cap = 4;
        const capped = computeVictoryRewards(winResult({ bossOrInvasionWin: true, cityCaptured: true }), cfg);
        assert.equals(4, capped.prestige.worldInfluence);
    });

    suite.test('名聲與天下影響：非勝利為 0', () => {
        const r = computeVictoryRewards(winResult({ outcome: 'loss', cityCaptured: true }), baseCfg);
        assert.equals(0, r.prestige.fame);
        assert.equals(0, r.prestige.worldInfluence);
    });

    // ---------- 純度 ----------
    suite.test('純函式：不改動輸入與設定', () => {
        const input = winResult({ mvpGeneralId: 'g_main' });
        const cfg = cloneCfg();
        const before = JSON.stringify({ input, cfg });
        computeVictoryRewards(input, cfg, { seed: 3 });
        assert.equals(before, JSON.stringify({ input, cfg }));
    });

    return suite;
}
