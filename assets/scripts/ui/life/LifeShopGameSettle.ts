// @spec-source → 市井店面小玩法結算寫入存檔（PROG-2-10795）
/**
 * LifeShopGameSettle — 店面小玩法結算寫入（純邏輯，不依賴 cc，可直接在 tests 跑）
 *
 * 一次玩法的入帳分兩條，都走既有的 API／存檔規則，不直接改欄位：
 *  - 熟練度：ports.practice → GameSession.applyLifeSkillPractice（沿用生活技能練習的存檔與每季次數）；
 *  - 銀兩與物品：ports.claim → reward.claim（共用獎勵框架，內容在 reward-config.json 的 bundleId）。
 * 順序：先練習、後獎勵。次數用完或存檔被拒（refused）時兩者都不入帳；
 * 練習已成功但獎勵領取失敗時，reward.ok＝false，畫面照實說明（熟練度已存）。
 */
import type { ApplyPracticeOutcome } from '../../core/life/LifeSkillPracticeSave';
import type { RewardGrantResult } from '../../shared/api/ApiCommands';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { IApiClient } from '../../shared/api/IApiClient';
import type { ShopTier } from './LifeShopGameLogic';

export interface ShopGainDef {
    bundleId: string;
    prof: number;
    msgKey: string;
}

export interface ShopSettleDef {
    sceneId: string;
    /** 熟練度寫入的生活技能 id；null＝無對應技能，不寫熟練度 */
    skill: string | null;
    gain: Record<ShopTier, ShopGainDef>;
}

export interface ShopRewardLine {
    itemId: string;
    qty: number;
}

export interface ShopRewardOutcome {
    ok: boolean;
    silver: number;
    items: ShopRewardLine[];
}

export interface ShopSettlePorts {
    practice(generalId: string, skillId: string, exp: number): Promise<ApplyPracticeOutcome>;
    claim(bundleId: string, grantKey: string, sourceRef: string): Promise<ShopRewardOutcome>;
}

export interface ShopSettleResult {
    tier: ShopTier;
    /** 沒有對應技能時為 null（不寫熟練度） */
    practice: ApplyPracticeOutcome | null;
    /** refused＝練習未入帳（次數用完或存檔被拒），此時不領獎勵 */
    refused: boolean;
    reward: ShopRewardOutcome | null;
}

/**
 * 結算一次店面小玩法。playId 必須每次玩法都不同（作為 reward.claim 的 grantKey，防止同一次重複入帳）。
 * generalId 為空（名冊與場景都沒有武將）時視為無法練習：不寫熟練度、也不領獎勵。
 */
export async function settleShopPlay(
    ports: ShopSettlePorts,
    def: ShopSettleDef,
    tier: ShopTier,
    generalId: string | undefined,
    playId: string,
): Promise<ShopSettleResult> {
    const gain = def.gain[tier];
    let practice: ApplyPracticeOutcome | null = null;
    if (def.skill && gain.prof > 0) {
        if (!generalId) return { tier, practice, refused: true, reward: null };
        practice = await ports.practice(generalId, def.skill, gain.prof);
        if (!practice.ok) return { tier, practice, refused: true, reward: null };
    }
    const reward = await ports.claim(gain.bundleId, `life_shop:${def.sceneId}:${playId}`, def.sceneId);
    return { tier, practice, refused: false, reward };
}

/** 共用獎勵框架入帳（reward.claim）：grantKey 每次玩法不同，帳本會擋同一 key 的重複入帳。 */
export async function claimShopReward(
    api: Pick<IApiClient, 'cmd'>,
    bundleId: string,
    grantKey: string,
    sourceRef: string,
): Promise<ShopRewardOutcome> {
    const fail: ShopRewardOutcome = { ok: false, silver: 0, items: [] };
    try {
        const res = await api.cmd<RewardGrantResult>('reward.claim', {
            bundleId,
            grantKey,
            source: { kind: SHOP_REWARD_SOURCE, ref: sourceRef },
        });
        if (isApiFail(res)) return fail;
        const items: ShopRewardLine[] = [];
        let silver = 0;
        for (const line of res.result.plan) {
            const applied = line.applied;
            if (applied.kind === 'currency' && applied.id === 'silver' && typeof applied.amount === 'number') silver += applied.amount;
            if (applied.kind === 'item' && typeof applied.itemId === 'string' && typeof applied.qty === 'number') items.push({ itemId: applied.itemId, qty: applied.qty });
        }
        return { ok: true, silver, items };
    } catch {
        return fail;
    }
}

/** reward-config.json 的 sources 允許值（bundle.sources 須包含此 kind） */
export const SHOP_REWARD_SOURCE = 'life_shop_game';
