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
import { withSavesHeld } from '../../core/systems/SavesHeld';
import type { ApplyPracticeOutcome } from '../../core/life/LifeSkillPracticeSave';
import type { RewardGrantResult } from '../../shared/api/ApiCommands';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { IApiClient } from '../../shared/api/IApiClient';
import shopGamesJson from '../../../resources/data/life-shop-games.json';
import { ShopStreak, streakBonusFor } from './LifeShopGameLogic';
import type { ShopTier, StreakBonusStep } from './LifeShopGameLogic';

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

/** 連擊與每日首次加成設定（data/life-shop-games.json 的 bonus 區塊；銀兩數量在 reward-config.json 的套件裡） */
export interface ShopBonusCfg {
    /** 只對這些店面生效 */
    shops: string[];
    /** 品級達到這一檔才算連擊 */
    minTier: ShopTier;
    streak: StreakBonusStep[];
    dailyBundleId: string;
}

export interface ShopBonusOutcome {
    /** 這一把算進去後的連擊數（0＝沒接上） */
    streak: number;
    streakSilver: number;
    dailySilver: number;
}

export interface ShopSettlePorts {
    practice(generalId: string, skillId: string, exp: number): Promise<ApplyPracticeOutcome>;
    claim(bundleId: string, grantKey: string, sourceRef: string): Promise<ShopRewardOutcome>;
    /** 沒有對應技能的店（裁縫、雜貨鋪）扣一次本季次數；false＝用完（GameSession.consumeShopPlayQuota） */
    quota(generalId: string): boolean;
    /** 採買成功入帳後通知宿主（主公小事 trade，每次玩法一筆；可省略） */
    lordDeed?(): void;
    /** 次數、熟練度和獎勵寫在同一筆存檔 */
    holdActionSaves?(): () => Promise<void>;
}

/** 採買小玩法的店面（市井大街雜貨鋪，data/life-shop-games.json 的 game＝pack）；只有這家計入主公小事 trade */
export const PURCHASE_GAME_SCENE_ID = 'mkt_grocery';

export interface ShopSettleResult {
    tier: ShopTier;
    /** 沒有對應技能時為 null（不寫熟練度） */
    practice: ApplyPracticeOutcome | null;
    /** refused＝練習未入帳（次數用完或存檔被拒），此時不領獎勵 */
    refused: boolean;
    /** 沒有對應技能的店本季次數用完（有技能的店看 practice.reason） */
    quotaExhausted?: boolean;
    reward: ShopRewardOutcome | null;
    /** 連擊與每日首次加成（沒有加成設定、或獎勵沒入帳時為 null） */
    bonus: ShopBonusOutcome | null;
}

export interface ShopSettleOpts {
    /** null＝關閉加成；預設讀 life-shop-games.json */
    bonus?: ShopBonusCfg | null;
    streak?: ShopStreak;
}

const DEFAULT_BONUS: ShopBonusCfg | null = ((shopGamesJson as unknown as { bonus?: ShopBonusCfg }).bonus) ?? null;
const SHARED_STREAK = new ShopStreak();

/**
 * 結算一次店面小玩法。playId 必須每次玩法都不同（作為 reward.claim 的 grantKey，防止同一次重複入帳）。
 * generalId 為空（名冊與場景都沒有武將）時視為無法練習：不寫熟練度、也不領獎勵。
 * 每家店都吃每季次數：有技能的店在練習時扣，沒有技能的店（裁縫、雜貨鋪）走 ports.quota。
 */
export async function settleShopPlay(
    ports: ShopSettlePorts,
    def: ShopSettleDef,
    tier: ShopTier,
    generalId: string | undefined,
    playId: string,
    opts: ShopSettleOpts = {},
): Promise<ShopSettleResult> {
    return withSavesHeld(ports, () => settleShopPlayOnce(ports, def, tier, generalId, playId, opts));
}

async function settleShopPlayOnce(
    ports: ShopSettlePorts,
    def: ShopSettleDef,
    tier: ShopTier,
    generalId: string | undefined,
    playId: string,
    opts: ShopSettleOpts,
): Promise<ShopSettleResult> {
    const gain = def.gain[tier];
    let practice: ApplyPracticeOutcome | null = null;
    if (def.skill && gain.prof > 0) {
        if (!generalId) return { tier, practice, refused: true, reward: null, bonus: null };
        practice = await ports.practice(generalId, def.skill, gain.prof);
        if (!practice.ok) return { tier, practice, refused: true, reward: null, bonus: null };
    } else if (!def.skill) {
        if (!generalId) return { tier, practice, refused: true, reward: null, bonus: null };
        if (!ports.quota(generalId)) return { tier, practice, refused: true, quotaExhausted: true, reward: null, bonus: null };
    }
    const reward = await ports.claim(gain.bundleId, `life_shop:${def.sceneId}:${playId}`, def.sceneId);
    // 採買成功（入帳、非 bad 檔）才計一筆主公小事 trade
    if (reward.ok && def.sceneId === PURCHASE_GAME_SCENE_ID && tier !== 'bad') ports.lordDeed?.();
    const bonus = reward.ok ? await settleBonus(ports, def.sceneId, tier, playId, opts) : null;
    return { tier, practice, refused: false, reward, bonus };
}

/** 連擊加成＋每日首次加成：各自獨立的 reward.claim；每日首次的 grantKey 含日期，帳本擋掉同日重複 */
async function settleBonus(ports: ShopSettlePorts, sceneId: string, tier: ShopTier, playId: string, opts: ShopSettleOpts): Promise<ShopBonusOutcome | null> {
    const cfg = opts.bonus === undefined ? DEFAULT_BONUS : opts.bonus;
    if (!cfg || cfg.shops.indexOf(sceneId) < 0) return null;
    const rec = (opts.streak ?? SHARED_STREAK).record(sceneId, tier, cfg.minTier);
    const out: ShopBonusOutcome = { streak: rec.streak, streakSilver: 0, dailySilver: 0 };
    const step = streakBonusFor(rec.streak, cfg.streak);
    if (step) {
        const r = await ports.claim(step.bundleId, `life_shop_streak:${sceneId}:${playId}`, sceneId);
        if (r.ok) out.streakSilver = r.silver;
    }
    if (rec.dailyFirst) {
        const r = await ports.claim(cfg.dailyBundleId, `life_shop_daily:${sceneId}:${rec.day}`, sceneId);
        if (r.ok) out.dailySilver = r.silver;
    }
    return out;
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
