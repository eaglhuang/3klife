// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §4 獎勵四區、實作卡 PROG-2-11473
/**
 * BattleVictoryRewards — 勝利結算獎勵純邏輯（純函式，不依賴 cc，不接畫面、不入帳）
 *
 * 輸入：戰場結束時既有的統計（勝負、戰損率、回合比、陣亡數、主將存活、首功、敵我均等級）與 battle-victory-result.json。
 * 輸出：星數、武將經驗與升級資訊、戰利品、名聲與天下影響。數值全在 JSON，改數值不動程式。
 * 亂數可注入：同一 seed 或同一 random 函式，結果必定相同（畫面不擲骰，入帳端也用同一組結果）。
 *
 * Unity 對照：像一支讀 ScriptableObject 的計算函式，戰鬥結束時呼叫一次，回傳要顯示與入帳的帳本草稿。
 */
import { GENERAL_FAME_AWARD } from './GeneralRankProgress';
import { ITEM_TREASURE } from './ItemDef';
import { scaleLootChance, scaleRewardAmount, selfDifficultyRewardMul, type SelfDifficulty } from './SelfDifficulty';

export type VictoryOutcome = 'win' | 'draw' | 'loss';
export type VictoryRole = 'commander' | 'deployed' | 'reserve';
export type VictoryRarity = 'N' | 'R' | 'SR' | 'SSR' | 'UR' | 'LR';

/** 與 battle-victory-result.json 對應的結構（只列本純函式會讀的欄位） */
export interface BattleVictoryResultConfig {
    schema: string;
    exp: {
        baseByOutcome: Record<VictoryOutcome, number>;
        starMultiplierPct: Record<string, number>;
        participationPct: Record<VictoryRole, number>;
        mvpBonusPct: number;
        enemyStrengthPct: { min: number; max: number; perLevelGapPct: number };
        perGeneralCap: number;
        levelCurve: { maxLevel: number; base: number; linear: number; quadratic: number };
        levelUpHint: { showAtRemainingPct: number };
    };
    stars: {
        conditions: Array<{ star: number; id: string; rule: Record<string, number | boolean | string> }>;
        retreatOrDrawMaxStars: number;
    };
    loot: {
        fixed: Array<{ kind: string; baseWin: number; rarity: VictoryRarity }>;
        starChanceMultiplierPct: Record<string, number>;
        chanceCap: number;
        rolls: Array<{ itemId: string; chance: number; min: number; max: number; rarity: VictoryRarity }>;
        displayGlowByRarity: Record<string, string>;
        maxVisibleSlots: number;
    };
    prestige: {
        worldInfluence: { onWin: number; onCityCaptured: number; onBossOrInvasionWin: number; cap: number };
    };
}

/** 一場戰鬥中一位出戰武將的輸入（等級與經驗由呼叫端傳入；GeneralConfig 目前沒有戰鬥等級欄位） */
export interface VictoryParticipant {
    generalId: string;
    role: VictoryRole;
    /** 目前等級，1 起算 */
    level: number;
    /** 目前等級內已累積的經驗（未升級前的進度） */
    expInLevel: number;
}

/** 戰場結束時既有統計；缺值一律視為條件未達成（不猜、不補） */
export interface VictoryBattleResult {
    outcome: VictoryOutcome;
    participants: readonly VictoryParticipant[];
    /** 首功武將（戰報首功欄）；沒有則無首功加成 */
    mvpGeneralId?: string;
    /** 我方、敵方出戰武將的平均等級，用於敵我強度 */
    ourAvgLevel: number;
    enemyAvgLevel: number;
    /** 戰損率 0～1（損兵 ÷ 出兵）；缺值時第 2 星不可得 */
    lostTroopsRate?: number;
    /** 主將是否存活；缺值視為未存活 */
    commanderAlive?: boolean;
    /** 使用回合 ÷ 回合上限 0～1；極速決戰沒有戰場回合，缺值時第 3 星不可得 */
    roundsUsedRatio?: number;
    /** 陣亡武將數；缺值時第 3 星不可得 */
    generalsFallen?: number;
    /** 斬敵將次數（名聲 +20 每次） */
    enemyCommandersSlain?: number;
    /** 是否奪下城池（天下影響 +3） */
    cityCaptured?: boolean;
    /** 是否為討伐或入侵勝利（名聲 40、天下影響 +5） */
    bossOrInvasionWin?: boolean;
}

export interface VictoryRewardOptions {
    /** 亂數 seed（預設 0）；同 seed 同結果 */
    seed?: number;
    /** 直接注入亂數函式（回傳 0～1），優先於 seed */
    random?: () => number;
    /**
     * 玩家自選難度（可選，自選難度規則）：呼叫端先經 resolveSelfDifficulty 過濾，沒有或功能關閉傳 null／不帶。
     * 勝利時糧草、黃金、武將經驗乘倍數，掉落只乘機率；名聲、戰功、軍令狀不乘；敗與平手不乘。
     */
    selfDifficulty?: SelfDifficulty | null;
}

export interface VictoryStarCheck {
    star: 1 | 2 | 3;
    id: string;
    met: boolean;
}

export interface VictoryExpResult {
    generalId: string;
    role: VictoryRole;
    gained: number;
    mvp: boolean;
    levelBefore: number;
    levelAfter: number;
    expBefore: number;
    expAfter: number;
    /** 目前等級升到下一級所需經驗；已達最高級為 null */
    expToNext: number | null;
    levelUp: boolean;
    /** 沒升級但差距已落在 showAtRemainingPct 之內：顯示「再 N 經驗升級」 */
    nearLevelUp: boolean;
    /** 再差幾點經驗升級（nearLevelUp 時有效；其餘為 null） */
    expNeeded: number | null;
}

export interface VictoryLootDrop {
    kind: 'currency' | 'item' | 'treasure';
    /** 貨幣為 food／gold；道具為 itemId */
    id: string;
    qty: number;
    rarity: VictoryRarity;
    /** 外框發光等級（none／soft／pulse／burst） */
    glow: string;
}

export interface VictoryRewards {
    outcome: VictoryOutcome;
    stars: 0 | 1 | 2 | 3;
    starChecks: VictoryStarCheck[];
    exp: VictoryExpResult[];
    loot: VictoryLootDrop[];
    /** 超出 maxVisibleSlots 的格數（畫面合併到「全部」格） */
    lootOverflow: number;
    prestige: {
        fame: number;
        worldInfluence: number;
    };
}

/** mulberry32：小型可重現亂數，給 seed 即得固定序列（手機端記憶體與效能都可接受） */
export function createSeededRandom(seed: number): () => number {
    let state = (Math.floor(seed) >>> 0) || 0x9e3779b9;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** 等級 L 升到 L+1 所需經驗：round(base + linear·L + quadratic·L²) */
export function expToNextLevel(config: BattleVictoryResultConfig, level: number): number {
    const c = config.exp.levelCurve;
    return Math.round(c.base + c.linear * level + c.quadratic * level * level);
}

/** 三條星數條件；第 3 星需第 2 星已達成（連續計星） */
function evaluateStars(battleResult: VictoryBattleResult, config: BattleVictoryResultConfig): { stars: 0 | 1 | 2 | 3; checks: VictoryStarCheck[] } {
    const [c1, c2, c3] = config.stars.conditions;
    const r2 = c2.rule as { lostTroopsRateMax: number; commanderAlive: boolean };
    const r3 = c3.rule as { roundsUsedRatioMax: number; generalsFallenMax: number };

    const win = battleResult.outcome === 'win';
    const star2Raw = battleResult.lostTroopsRate !== undefined
        && battleResult.lostTroopsRate <= r2.lostTroopsRateMax
        && battleResult.commanderAlive === true;
    const star3Raw = battleResult.roundsUsedRatio !== undefined
        && battleResult.roundsUsedRatio <= r3.roundsUsedRatioMax
        && battleResult.generalsFallen !== undefined
        && battleResult.generalsFallen <= r3.generalsFallenMax;

    const checks: VictoryStarCheck[] = [
        { star: 1, id: c1.id, met: win },
        { star: 2, id: c2.id, met: star2Raw },
        { star: 3, id: c3.id, met: star3Raw },
    ];

    // 平手、敗北不計星（retreatOrDrawMaxStars 為 0）；勝利起算 1 星，第 3 星需第 2 星已達成
    let stars: 0 | 1 | 2 | 3 = 0;
    if (win) {
        stars = 1;
        if (star2Raw) {
            stars = 2;
            if (star3Raw) stars = 3;
        }
    }
    return { stars, checks };
}

function computeExp(
    battleResult: VictoryBattleResult,
    config: BattleVictoryResultConfig,
    stars: 0 | 1 | 2 | 3,
    expMul: number,
): VictoryExpResult[] {
    const e = config.exp;
    const base = e.baseByOutcome[battleResult.outcome];
    // 非勝利沒有星，倍率取 100（即 ×1.0）
    const starPct = stars > 0 ? e.starMultiplierPct[String(stars)] : 100;
    const enemyPct = clamp(
        100 + (battleResult.enemyAvgLevel - battleResult.ourAvgLevel) * e.enemyStrengthPct.perLevelGapPct,
        e.enemyStrengthPct.min,
        e.enemyStrengthPct.max,
    );
    const hint = config.exp.levelUpHint.showAtRemainingPct;

    return battleResult.participants.map((p) => {
        const mvp = battleResult.mvpGeneralId !== undefined && p.generalId === battleResult.mvpGeneralId;
        const mvpPct = mvp ? 100 + e.mvpBonusPct : 100;
        const raw = base * (starPct / 100) * (e.participationPct[p.role] / 100) * (mvpPct / 100) * (enemyPct / 100);
        // 自選難度的經驗倍數放在單將上限之後乘（只在勝利時 expMul ≠ 1）；沒有自選難度時 expMul 為 1，結果不變
        const gained = scaleRewardAmount(Math.min(e.perGeneralCap, Math.round(raw)), expMul);

        let level = p.level;
        let exp = p.expInLevel + gained;
        const maxLevel = e.levelCurve.maxLevel;
        while (level < maxLevel && exp >= expToNextLevel(config, level)) {
            exp -= expToNextLevel(config, level);
            level++;
        }
        const levelUp = level > p.level;
        const atMax = level >= maxLevel;
        const expToNext = atMax ? null : expToNextLevel(config, level);
        if (atMax) exp = 0;
        const expNeeded = expToNext !== null ? expToNext - exp : null;
        const nearLevelUp = expToNext !== null && !levelUp && expNeeded !== null
            && expNeeded <= expToNext * hint / 100;

        return {
            generalId: p.generalId,
            role: p.role,
            gained,
            mvp,
            levelBefore: p.level,
            levelAfter: level,
            expBefore: p.expInLevel,
            expAfter: exp,
            expToNext,
            levelUp,
            nearLevelUp,
            expNeeded: nearLevelUp ? expNeeded : null,
        };
    });
}

function computeLoot(
    battleResult: VictoryBattleResult,
    config: BattleVictoryResultConfig,
    stars: 0 | 1 | 2 | 3,
    random: () => number,
    rewardMul: number,
): { loot: VictoryLootDrop[]; overflow: number } {
    const loot: VictoryLootDrop[] = [];
    if (battleResult.outcome !== 'win') return { loot, overflow: 0 };

    const glowOf = (rarity: VictoryRarity): string => config.loot.displayGlowByRarity[rarity] ?? 'none';
    // 固定資源（糧草、黃金）：只有勝利發，不乘星數
    for (const f of config.loot.fixed) {
        loot.push({ kind: 'currency', id: f.kind, qty: scaleRewardAmount(f.baseWin, rewardMul), rarity: f.rarity, glow: glowOf(f.rarity) });
    }
    // 擲骰項目：星數只乘機率，單項上限 chanceCap；每項各擲一次，順序固定
    const mult = config.loot.starChanceMultiplierPct[String(stars > 0 ? stars : 1)] / 100;
    for (const roll of config.loot.rolls) {
        // 自選難度只乘機率（夾在 0～chanceCap）；倍數為 1 時原值回傳，亂數次數不變
        const p = scaleLootChance(Math.min(config.loot.chanceCap, roll.chance * mult), rewardMul, config.loot.chanceCap);
        if (random() >= p) continue;
        const span = Math.max(0, roll.max - roll.min);
        const qty = roll.min + Math.floor(random() * (span + 1));
        loot.push({
            kind: roll.itemId === ITEM_TREASURE ? 'treasure' : 'item',
            id: roll.itemId,
            qty,
            rarity: roll.rarity,
            glow: glowOf(roll.rarity),
        });
    }
    const overflow = Math.max(0, loot.length - config.loot.maxVisibleSlots);
    return { loot, overflow };
}

/**
 * 勝利結算獎勵草稿（純函式）。
 * 只讀 battleResult 與 config，不改任何狀態；入帳與畫面由後續卡處理。
 */
export function computeVictoryRewards(
    battleResult: VictoryBattleResult,
    config: BattleVictoryResultConfig,
    options: VictoryRewardOptions = {},
): VictoryRewards {
    const random = options.random ?? createSeededRandom(options.seed ?? 0);
    const { stars, checks } = evaluateStars(battleResult, config);
    // 自選難度倍數只在勝利時生效；敗與平手一律 1
    const rewardMul = battleResult.outcome === 'win' ? selfDifficultyRewardMul(options.selfDifficulty ?? null) : 1;
    const exp = computeExp(battleResult, config, stars, rewardMul);
    const { loot, overflow } = computeLoot(battleResult, config, stars, random, rewardMul);

    // 名聲：勝利才給（討伐／入侵勝 40，一般勝 15），斬敵將每位 +20；敗平名聲走 battleFameGain 既有帳，不在此算
    let fame = 0;
    let worldInfluence = 0;
    if (battleResult.outcome === 'win') {
        const base = battleResult.bossOrInvasionWin ? GENERAL_FAME_AWARD.bossOrInvasionWin : GENERAL_FAME_AWARD.battleWin;
        fame = base + (battleResult.enemyCommandersSlain ?? 0) * GENERAL_FAME_AWARD.enemyCommanderSlain;
        const wi = config.prestige.worldInfluence;
        worldInfluence = wi.onWin
            + (battleResult.cityCaptured ? wi.onCityCaptured : 0)
            + (battleResult.bossOrInvasionWin ? wi.onBossOrInvasionWin : 0);
        worldInfluence = Math.min(wi.cap, worldInfluence);
    }

    return {
        outcome: battleResult.outcome,
        stars,
        starChecks: checks,
        exp,
        loot,
        lootOverflow: overflow,
        prestige: { fame, worldInfluence },
    };
}
