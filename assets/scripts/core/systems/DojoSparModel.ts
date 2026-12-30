// @spec-source → 師門切磋與拜帖規格書.md §4 彩頭（師門信物）、§6 信物換積分（PROG-2-10430）；數值見 学府題目裁決落地_1207.md 第三節（PROG-2-11081）
/**
 * DojoSparModel — 道場切磋彩頭（道場信物）與信物換積分純邏輯（純邏輯，不依賴 cc）
 *
 * 規則要點：
 * - 不押銀兩：下帖與應戰各放 wagerToken（1）枚信物作彩頭，結算時全數退回，不賠錢。
 * - 首次成立道場贈 starterTokens（2）枚，每道場只一次（由呼叫端記錄是否已贈）。
 * - 系統加發受每道場每季上限 tokenMintCapPerSeason（12）限制；達上限後押金照退、加發為 0。
 * - 信物換積分：每消耗 1 枚 +60 道場積分，每季封頂 300；不計入師承稱號。
 * - 信物不可購買（purchasable = false），只走系統獲得。
 * - 數值來源：assets/resources/data/dojo-spar-config.json。
 */
import dojoSparConfigJson from '../../../resources/data/dojo-spar-config.json';

export interface DojoSparConfig {
    schemaVersion: number;
    status: string;
    wagerToken: number;
    starterTokens: number;
    winMintTokens: number;
    loseMintTokens: number;
    /** provisional：平手時雙方各加發 1 枚（與敗方保底相同），彩頭全數退回 */
    drawMintTokens: number;
    tokenMintCapPerSeason: number;
    tokenToHouseScore: number;
    tokenHouseScoreCapPerSeason: number;
    purchasable: boolean;
}

export const DOJO_SPAR_CONFIG: Readonly<DojoSparConfig> = dojoSparConfigJson as DojoSparConfig;


/** 首次成立道場的信物贈與：未曾贈過才給 starterTokens，已贈過回 0（只一次）。 */
export function grantStarterTokens(params: { alreadyGranted: boolean }): { granted: number } {
    return { granted: params.alreadyGranted ? 0 : DOJO_SPAR_CONFIG.starterTokens };
}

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

/** 結算道場切磋：雙方彩頭全數退回，依勝負由系統加發信物（受每季上限限制，不賠錢）。 */
export function settleDojoSpar(input: Readonly<SparSettleInput>): SparSettleResult {
    const wager = DOJO_SPAR_CONFIG.wagerToken;
    if (input.challengerTokens < wager || input.defenderTokens < wager) {
        return { ok: false, reason: 'INSUFFICIENT_TOKEN' };
    }

    const cRawGain =
        input.winner === 'draw'
            ? DOJO_SPAR_CONFIG.drawMintTokens
            : input.winner === 'challenger'
                ? DOJO_SPAR_CONFIG.winMintTokens
                : DOJO_SPAR_CONFIG.loseMintTokens;
    const dRawGain =
        input.winner === 'draw'
            ? DOJO_SPAR_CONFIG.drawMintTokens
            : input.winner === 'defender'
                ? DOJO_SPAR_CONFIG.winMintTokens
                : DOJO_SPAR_CONFIG.loseMintTokens;

    const cRemainCap = Math.max(0, DOJO_SPAR_CONFIG.tokenMintCapPerSeason - input.challengerMintedThisSeason);
    const dRemainCap = Math.max(0, DOJO_SPAR_CONFIG.tokenMintCapPerSeason - input.defenderMintedThisSeason);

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

/** 消耗道場信物兌換道場積分（每枚 +60，每季封頂 300）。 */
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
    const remainScoreCap = Math.max(0, DOJO_SPAR_CONFIG.tokenHouseScoreCapPerSeason - params.scoreGainedThisSeason);
    if (remainScoreCap <= 0) {
        return { ok: false, reason: 'SEASON_CAP_REACHED' };
    }

    const maxSpendableByCap = Math.ceil(remainScoreCap / DOJO_SPAR_CONFIG.tokenToHouseScore);
    const actualSpend = Math.min(params.tokensToSpend, maxSpendableByCap);
    const scoreAdded = Math.min(actualSpend * DOJO_SPAR_CONFIG.tokenToHouseScore, remainScoreCap);

    return {
        ok: true,
        spentTokens: actualSpend,
        scoreAdded,
        remainingTokens: params.ownedTokens - actualSpend,
    };
}
