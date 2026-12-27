// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §4；使用者裁決 2026-12-22：畫面上的獎勵要真的入帳
/**
 * VictoryRewardGrant — 勝利結算「畫面數字」與「入帳數字」的唯一轉接（純函式，不依賴 cc）。
 *
 * 一場只算一次 computeVictoryRewards：victoryGrantOf 轉成入帳單交給 recordBattle，取代戰後獎懲的勝利預設值（不是再加一份）；
 * 入帳後再用 rewardsAsGranted 把畫面改成實際入帳值（倉庫滿會被截）。
 *
 * Unity 對照：像把 UI 要顯示的獎勵 DTO 轉成發獎服務的請求，再用回應更新 UI。
 */
import type { BattleAftermathLedger, LootDrop } from './BattleAftermath';
import { GENERAL_FAME_AWARD } from './GeneralRankProgress';
import type { VictoryLootDrop, VictoryRewards } from './BattleVictoryRewards';
import { ITEM_QUICK_RESOLVE_WRIT } from './ItemDef';

/** 勝利入帳單：有這張單時，取代 BATTLE_AFTERMATH_TUNING 的勝利獎勵與戰利品擲骰 */
export interface VictoryGrant {
    food: number;
    gold: number;
    generalExp: number;
    loot: readonly LootDrop[];
    /** 斬敵將名聲；勝場 +15 與單挑名聲由 recordBattle 既有流程給，這裡只放那兩條沒給的部分 */
    slainFame: number;
}

/** 入帳後的畫面資料；capped 為被上限截掉的貨幣 id */
export interface GrantedRewards { rewards: VictoryRewards; capped: ReadonlySet<string> }

/** 每場固定的戰利品種子（開戰時抽一次） */
export function newBattleRewardSeed(random: () => number = Math.random): number {
    return Math.floor(random() * 0xffffffff) + 1;
}

/** 戰損率＝損兵 ÷ 出兵；沒有出征帳本回 undefined（第 2 星不可得），沒派兵視為 0 */
export function lostTroopsRateOf(sortie: { lostTroops: number; returnedTroops: number } | null | undefined): number | undefined {
    if (!sortie) return undefined;
    const deployed = sortie.lostTroops + sortie.returnedTroops;
    return deployed > 0 ? sortie.lostTroops / deployed : 0;
}

export function victoryGrantOf(rewards: VictoryRewards): VictoryGrant {
    const qtyOf = (id: string): number => rewards.loot.find((l) => l.kind === 'currency' && l.id === id)?.qty ?? 0;
    return {
        food: qtyOf('food'),
        gold: qtyOf('gold'),
        generalExp: rewards.exp[0]?.gained ?? 0,
        loot: rewards.loot.filter((l) => l.kind !== 'currency').map((l) => ({ itemId: l.id, quantity: l.qty })),
        slainFame: Math.max(0, rewards.prestige.fame - GENERAL_FAME_AWARD.battleWin),
    };
}

/** 沒有入帳來源的項目不顯示：教學戰不給獎懲、天下影響沒有存檔欄位、主將不在名冊就沒有名聲與功業 */
export function payableRewards(rewards: VictoryRewards, ctx: { teaching: boolean; commanderInRoster: boolean }): VictoryRewards {
    return {
        ...rewards,
        loot: ctx.teaching ? [] : rewards.loot,
        lootOverflow: ctx.teaching ? 0 : rewards.lootOverflow,
        exp: ctx.commanderInRoster ? rewards.exp : [],
        prestige: { fame: ctx.commanderInRoster ? rewards.prestige.fame : 0, worldInfluence: 0 },
    };
}

/** 入帳後的畫面資料：糧草、黃金改用帳本實收；完全沒入帳也沒被截（沒有錢包）的貨幣拿掉 */
export function rewardsAsGranted(rewards: VictoryRewards, ledger: Readonly<BattleAftermathLedger>): GrantedRewards {
    const capped = new Set<string>();
    const loot = rewards.loot.flatMap((drop) => {
        if (drop.kind !== 'currency') return [drop];
        const [qty, cut] = drop.id === 'food' ? [ledger.food, ledger.foodTruncated] : [ledger.gold, ledger.goldTruncated];
        if (cut > 0) capped.add(drop.id);
        return qty > 0 || cut > 0 ? [{ ...drop, qty }] : [];
    });
    return { rewards: { ...rewards, loot }, capped };
}

/** 勝利獎勵單以外、同一場另外入帳的東西（recordBattle 回報實際數量） */
export interface ExtraBattleGrants {
    quickResolveWrits?: number;
    firstBattleTickets?: number;
    duelFame?: Readonly<Record<string, number>>;
}

/** 把另外入帳的軍令狀、教官券、單挑名聲併進勝利畫面；排在最前面，超過可見格數的算進「全部」 */
export function rewardsWithExtras(rewards: VictoryRewards, extras: ExtraBattleGrants, commanderId: string | null, maxVisibleSlots: number): VictoryRewards {
    const drops: VictoryLootDrop[] = [
        { id: 'mentorTickets', qty: extras.firstBattleTickets ?? 0 },
        { id: ITEM_QUICK_RESOLVE_WRIT, qty: extras.quickResolveWrits ?? 0 },
    ].filter((d) => d.qty > 0).map((d) => ({ kind: 'item' as const, ...d, rarity: 'R' as const, glow: 'soft' }));
    const fame = commanderId ? extras.duelFame?.[commanderId] ?? 0 : 0;
    if (drops.length === 0 && fame === 0) return rewards;
    const loot = [...drops, ...rewards.loot];
    return {
        ...rewards,
        loot,
        lootOverflow: drops.length > 0 ? Math.max(rewards.lootOverflow, loot.length - maxVisibleSlots) : rewards.lootOverflow,
        prestige: { ...rewards.prestige, fame: rewards.prestige.fame + fame },
    };
}
