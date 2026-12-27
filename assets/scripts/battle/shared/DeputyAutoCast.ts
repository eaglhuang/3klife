// @spec-source → 使用者 12/20 裁決：兩位副將上場後依個性各放一次奧義與軍師戰法；實作卡 PROG-2-12597
/**
 * 副將自動施放時機（純函式，不碰戰場狀態）。
 *
 * 條件都設計成「單調」：一旦成立就一直成立，配合「各放一次」旗標，即使當下不能施放（還沒輪到玩家、沒有目標）
 * 也會在之後的回合補放，不會漏掉。
 * - 勇（Brave）：開戰（第 1 回合）
 * - 智（Wise）：第 3 回合起
 * - 忠（Loyal）：主將血量降到一半以下
 * - 玩（Playful）：固定種子決定的回合（第 2～6 回合），同一組陣容每次都一樣，防止讀檔刷時機
 */
export type DeputyPersonality = 'Loyal' | 'Brave' | 'Wise' | 'Playful';

export const DEPUTY_WISE_TURN = 3;
export const DEPUTY_LOYAL_HP_RATIO = 0.5;
export const DEPUTY_PLAYFUL_MIN_TURN = 2;
export const DEPUTY_PLAYFUL_MAX_TURN = 6;

/** FNV-1a 32 位雜湊（固定、不依賴任何亂數源） */
function hash32(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** 玩（Playful）副將的施放回合：由種子字串固定算出，介於 MIN 與 MAX 之間 */
export function playfulFireTurn(seedKey: string): number {
    const span = DEPUTY_PLAYFUL_MAX_TURN - DEPUTY_PLAYFUL_MIN_TURN + 1;
    return DEPUTY_PLAYFUL_MIN_TURN + (hash32(seedKey) % span);
}

export interface DeputyAutoCastContext {
    turn: number;
    /** 主將目前血量比例（0～1） */
    commanderHpRatio: number;
}

/**
 * 副將的張飛怒吼改成「敵兵進到我方本陣前兩排才放」（docs/reports/zhang-fei-deputy-proposal.md）。
 * 使用者已選定（總PM 1250）：仍自動放一次、威力照舊，只改時機。
 */
export const DEPUTY_ROAR_HOLD = {
    enabled: true,
    skillId: 'zhang-fei-roar',
    /** 我方本陣是第 0 排；敵兵走到這一排（含）以內才放 */
    enemyMaxDepth: 1,
};

/** 這次要不要先扣住不放（不算放過，之後再看） */
export function holdDeputyUltimate(skillId: string, enemyDepths: readonly number[]): boolean {
    if (!DEPUTY_ROAR_HOLD.enabled || skillId !== DEPUTY_ROAR_HOLD.skillId) return false;
    return !enemyDepths.some((depth) => depth <= DEPUTY_ROAR_HOLD.enemyMaxDepth);
}

export function deputyShouldFire(personality: DeputyPersonality, ctx: DeputyAutoCastContext, seedKey: string): boolean {
    switch (personality) {
        case 'Brave':
            return ctx.turn >= 1;
        case 'Wise':
            return ctx.turn >= DEPUTY_WISE_TURN;
        case 'Loyal':
            return ctx.commanderHpRatio <= DEPUTY_LOYAL_HP_RATIO;
        case 'Playful':
            return ctx.turn >= playfulFireTurn(seedKey);
        default:
            return false;
    }
}

/** 單位副將的施放進度（「各放一次」旗標） */
export interface DeputyCastProgress {
    ultimateDone: boolean;
    tacticDone: boolean;
    /** 奧義最近一次「真的嘗試」的回合（-1＝還沒試）；同回合只試一次，下一回合才再試 */
    ultTriedTurn?: number;
    /** 戰法最近一次「真的嘗試」的回合（-1＝還沒試） */
    tacticTriedTurn?: number;
}

/** applied=放出去了；unavailable=這招放不出，不用再試；retry=這回合試過但現在不行；no-target=沒有目標，不算嘗試 */
export type DeputyUltimateResult = 'applied' | 'unavailable' | 'retry' | 'no-target';
export type DeputyTacticResult = 'ok' | 'none' | 'cooling' | 'failed' | 'locked' | 'no-target';

export interface DeputyCastHooks {
    /** 嘗試放奧義 */
    castUltimate(): DeputyUltimateResult;
    /** 嘗試放戰法（底排主動技入口的回傳值） */
    castTactic(): DeputyTacticResult;
}

/**
 * 單一副將的一次檢查：時機到了才放，已放的不重放，放不出的留到之後回合補放。
 * 回傳這次實際放出的招數。
 */
export function stepDeputyAutoCast(
    progress: DeputyCastProgress,
    personality: DeputyPersonality,
    ctx: DeputyAutoCastContext,
    seedKey: string,
    hooks: DeputyCastHooks,
): number {
    if ((progress.ultimateDone && progress.tacticDone) || !deputyShouldFire(personality, ctx, seedKey)) return 0;
    let used = 0;
    // 每回合每招最多試一次（被擋的提示也只因此出現一次）；沒有目標不算嘗試，同回合可再試
    if (!progress.ultimateDone && progress.ultTriedTurn !== ctx.turn) {
        const r = hooks.castUltimate();
        if (r !== 'no-target') progress.ultTriedTurn = ctx.turn;
        if (r === 'applied') { progress.ultimateDone = true; used += 1; }
        else if (r === 'unavailable') progress.ultimateDone = true;
    }
    if (!progress.tacticDone && progress.tacticTriedTurn !== ctx.turn) {
        const r = hooks.castTactic();
        if (r !== 'no-target') progress.tacticTriedTurn = ctx.turn;
        if (r === 'ok') { progress.tacticDone = true; used += 1; }
        else if (r === 'none') progress.tacticDone = true;
    }
    return used;
}

/**
 * 奧義分鏡（cut-in）要播誰的：事件帶了施放者武將 id（副將放招）就用他的，沒帶才用主將。
 * 避免副將放奧義時借用主將的分鏡與立繪。
 */
export function ultimateCutinGeneralId(casterGeneralId: string | null | undefined, mainGeneralId: string | null | undefined): string | undefined {
    return casterGeneralId || mainGeneralId || undefined;
}
