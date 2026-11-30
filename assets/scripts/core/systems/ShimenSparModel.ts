// @spec-source → 師門切磋與拜帖規格書.md §4 彩頭（師門信物）、§6 信物換積分（PROG-2-10430）
/**
 * ShimenSparModel — 師門切磋彩頭（師門信物）與信物換積分純邏輯（純邏輯，不依賴 cc）
 *
 * 規則要點：
 * - 不押銀兩：下帖與應戰各放 wagerToken（1）枚信物作彩頭，結算時全數退回，不賠錢。
 * - 系統加發受每師門每季上限 tokenMintCapPerSeason（12）限制；達上限後押金照退、加發為 0。
 * - 信物換積分：每消耗 1 枚 +60 師門積分，每季封頂 300；不計入師承稱號。
 */

export const SHIMEN_SPAR_DEFAULTS = {
    wagerToken: 1,
    winMintTokens: 2,
    loseMintTokens: 1,
    /** provisional：平手時雙方各加發 1 枚（與敗方保底相同），彩頭全數退回 */
    drawMintTokens: 1,
    tokenMintCapPerSeason: 12,
    tokenToHouseScore: 60,
    tokenHouseScoreCapPerSeason: 300,
} as const;

export interface SparSettleInput {
    challengerTokens: number;
    defenderTokens: number;
    challengerMintedThisSeason: number;
    defenderMintedThisSeason: number;
    winner: 'challenger' | 'defender' | 'draw';
}

export type SparSettleResult =
    | {
          ok: true;
          challengerTokensAfter: number;
          defenderTokensAfter: number;
          challengerMintedAdded: number;
          defenderMintedAdded: number;
      }
    | { ok: false; reason: 'INSUFFICIENT_TOKEN' };

/** 結算師門切磋：雙方彩頭全數退回，依勝負由系統加發信物（受每季上限限制，不賠錢）。 */
export function settleShimenSpar(input: Readonly<SparSettleInput>): SparSettleResult {
    const wager = SHIMEN_SPAR_DEFAULTS.wagerToken;
    if (input.challengerTokens < wager || input.defenderTokens < wager) {
        return { ok: false, reason: 'INSUFFICIENT_TOKEN' };
    }

    const cRawGain =
        input.winner === 'draw'
            ? SHIMEN_SPAR_DEFAULTS.drawMintTokens
            : input.winner === 'challenger'
                ? SHIMEN_SPAR_DEFAULTS.winMintTokens
                : SHIMEN_SPAR_DEFAULTS.loseMintTokens;
    const dRawGain =
        input.winner === 'draw'
            ? SHIMEN_SPAR_DEFAULTS.drawMintTokens
            : input.winner === 'defender'
                ? SHIMEN_SPAR_DEFAULTS.winMintTokens
                : SHIMEN_SPAR_DEFAULTS.loseMintTokens;

    const cRemainCap = Math.max(0, SHIMEN_SPAR_DEFAULTS.tokenMintCapPerSeason - input.challengerMintedThisSeason);
    const dRemainCap = Math.max(0, SHIMEN_SPAR_DEFAULTS.tokenMintCapPerSeason - input.defenderMintedThisSeason);

    const cAdded = Math.min(cRawGain, cRemainCap);
    const dAdded = Math.min(dRawGain, dRemainCap);

    // 彩頭全數退回 + 系統加發
    return {
        ok: true,
        challengerTokensAfter: input.challengerTokens + cAdded,
        defenderTokensAfter: input.defenderTokens + dAdded,
        challengerMintedAdded: cAdded,
        defenderMintedAdded: dAdded,
    };
}

/** 消耗師門信物兌換師門積分（每枚 +60，每季封頂 300）。 */
export function exchangeTokensForHouseScore(params: {
    ownedTokens: number;
    tokensToSpend: number;
    scoreGainedThisSeason: number;
}): { ok: true; spentTokens: number; scoreAdded: number; remainingTokens: number } | { ok: false; reason: 'INVALID_AMOUNT' | 'INSUFFICIENT_TOKEN' | 'SEASON_CAP_REACHED' } {
    if (!Number.isInteger(params.tokensToSpend) || params.tokensToSpend <= 0) {
        return { ok: false, reason: 'INVALID_AMOUNT' };
    }
    if (params.ownedTokens < params.tokensToSpend) {
        return { ok: false, reason: 'INSUFFICIENT_TOKEN' };
    }
    const remainScoreCap = Math.max(0, SHIMEN_SPAR_DEFAULTS.tokenHouseScoreCapPerSeason - params.scoreGainedThisSeason);
    if (remainScoreCap <= 0) {
        return { ok: false, reason: 'SEASON_CAP_REACHED' };
    }

    const maxSpendableByCap = Math.ceil(remainScoreCap / SHIMEN_SPAR_DEFAULTS.tokenToHouseScore);
    const actualSpend = Math.min(params.tokensToSpend, maxSpendableByCap);
    const scoreAdded = Math.min(actualSpend * SHIMEN_SPAR_DEFAULTS.tokenToHouseScore, remainScoreCap);

    return {
        ok: true,
        spentTokens: actualSpend,
        scoreAdded,
        remainingTokens: params.ownedTokens - actualSpend,
    };
}
