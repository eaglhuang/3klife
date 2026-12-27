/**
 * Y2SpringGifts — 第 2 年春季 3 件小事（純邏輯，不依賴 cc）
 *
 * 規格來源：docs/遊戲規格文件/系統規格書/第2年四季_12件小事_開工規格頁_v1.md（Y2-SP-01～03）。
 *  - 只給真實結算用的效果：銀兩、交情（對武將）、軍糧、體力（對武將）、親子（對一位孩子）。
 *    精力、心情不是獎勵也沒有結算埠，規格裡的精力／心情欄位本模組不處理。
 *  - 旗標用既有 storyMeta.flags，鍵帶年季（flag_y2_sp_*）；旗標已寫入＝這件已給過，不再出。
 *  - 單件交情上限 8、單件親子上限 3（規格共用硬規格）。
 *  - 孩子只看 ageMin 以上者；沒有合格孩子走無子版（規格的替補），無子版沒有親子效果。
 *  - 武將：候選依序取第一位「在城」者；沒有就走替補候選；全無則本件不出。
 * 不負責：畫面、台詞（規格未附台詞，本模組只有鍵）、扣款與入帳（呼叫端用 applyStreetEventOutcome）。
 */

export interface SpringGiftEffect {
    /** 銀兩（正＝得到，負＝花費） */
    readonly silver?: number;
    /** 交情（對武將） */
    readonly friendship?: number;
    /** 軍糧（正＝入帳，負＝花費） */
    readonly grain?: number;
    /** 體力（對武將，負＝消耗） */
    readonly stamina?: number;
    /** 親子（對一位孩子） */
    readonly childBond?: number;
}

export interface SpringGiftOptionDef {
    readonly id: 'A' | 'B' | 'C';
    /** 有合格孩子時的效果 */
    readonly withChild: SpringGiftEffect;
    /** 無合格孩子（或規格指定改走替補）時的效果 */
    readonly withoutChild: SpringGiftEffect;
}

export interface SpringGiftDef {
    readonly id: 'Y2-SP-01' | 'Y2-SP-02' | 'Y2-SP-03';
    /** 旗標鍵（storyMeta.flags）；寫入即代表這件已給過 */
    readonly flagKey: string;
    /** 需要武將時的候選（依序，先在城者優先）；空陣列＝不需武將 */
    readonly generalIds: readonly string[];
    /** 孩子最低年齡；不合格走無子版 */
    readonly childMinAge: number;
    readonly options: readonly SpringGiftOptionDef[];
}

/** 單件交情上限（規格共用硬規格） */
export const SPRING_GIFT_FRIENDSHIP_CAP = 8;
/** 單件親子上限（規格共用硬規格） */
export const SPRING_GIFT_CHILD_BOND_CAP = 3;

export const Y2_SPRING_GIFTS: readonly SpringGiftDef[] = [
    {
        id: 'Y2-SP-01',
        flagKey: 'flag_y2_sp_spear_mark',
        generalIds: ['zhao-yun'],
        childMinAge: 6,
        options: [
            { id: 'A', withChild: { silver: -50, stamina: -10, friendship: 6, childBond: 3 }, withoutChild: { silver: -50, stamina: -10, friendship: 6 } },
            { id: 'B', withChild: { silver: 80, friendship: 4, childBond: 1 }, withoutChild: { silver: 80, friendship: 4 } },
            { id: 'C', withChild: { silver: -80, grain: -20, friendship: 8 }, withoutChild: { silver: -80, grain: -20, friendship: 8 } },
        ],
    },
    {
        id: 'Y2-SP-02',
        flagKey: 'flag_y2_sp_lantern_help',
        generalIds: [],
        childMinAge: 0,
        options: [
            { id: 'A', withChild: { silver: -40 }, withoutChild: { silver: -40 } },
            { id: 'B', withChild: { silver: 40 }, withoutChild: { silver: 40 } },
        ],
    },
    {
        id: 'Y2-SP-03',
        flagKey: 'flag_y2_sp_kite_branch',
        generalIds: [],
        childMinAge: 6,
        options: [
            { id: 'A', withChild: { stamina: -10, childBond: 3 }, withoutChild: { stamina: -10 } },
            { id: 'B', withChild: { silver: -25, childBond: 2 }, withoutChild: { silver: -25 } },
        ],
    },
];

export interface SpringGiftContext {
    /** 武將是否在城、可用（名冊內、未死、未被擒、非導師卡） */
    readonly generalInCity: (generalId: string) => boolean;
    /** 家中孩子與實際年齡（GameSession.actualAgeOf） */
    readonly children: readonly { readonly id: string; readonly age: number }[];
    /** 旗標是否已寫入（storyMeta.flags） */
    readonly flagSet: (key: string) => boolean;
    /** 武將替補池（依序）：規格的「改抽城內已認識武將」；不傳就沒有替補 */
    readonly fallbackGeneralIds?: readonly string[];
}

export interface SpringGiftOffer {
    readonly eventId: SpringGiftDef['id'];
    readonly flagKey: string;
    /** 出場武將；不需要武將的件為 null */
    readonly generalId: string | null;
    /** 合格孩子；沒有就是 null（無子版） */
    readonly childId: string | null;
    /** 選項效果（已依有無孩子選版、已套上限） */
    readonly options: readonly { readonly id: SpringGiftOptionDef['id']; readonly effect: SpringGiftEffect }[];
}

/** 上限夾住：交情不超過 8、親子不超過 3（負值不動） */
export function capSpringGiftEffect(effect: SpringGiftEffect): SpringGiftEffect {
    const out: { -readonly [K in keyof SpringGiftEffect]: SpringGiftEffect[K] } = { ...effect };
    if ((out.friendship ?? 0) > SPRING_GIFT_FRIENDSHIP_CAP) out.friendship = SPRING_GIFT_FRIENDSHIP_CAP;
    if ((out.childBond ?? 0) > SPRING_GIFT_CHILD_BOND_CAP) out.childBond = SPRING_GIFT_CHILD_BOND_CAP;
    return out;
}

/** 依事件 id 找定義 */
export function springGiftDefOf(eventId: string): SpringGiftDef | undefined {
    return Y2_SPRING_GIFTS.find((d) => d.id === eventId);
}

/**
 * 解析這件小事現在能不能出、出場人是誰、選項效果。
 * 旗標已寫入、需要的武將全不在城、或定義不存在 → null（本件不出）。
 */
export function resolveSpringGift(eventId: string, ctx: SpringGiftContext): SpringGiftOffer | null {
    const def = springGiftDefOf(eventId);
    if (!def || ctx.flagSet(def.flagKey)) return null;
    let generalId: string | null = null;
    if (def.generalIds.length > 0) {
        const pool = [...def.generalIds, ...(ctx.fallbackGeneralIds ?? [])];
        generalId = pool.find((id) => ctx.generalInCity(id)) ?? null;
        if (!generalId) return null;
    }
    const child = ctx.children.find((c) => c.age >= def.childMinAge) ?? null;
    const options = def.options.map((o) => ({
        id: o.id,
        effect: capSpringGiftEffect(child ? o.withChild : o.withoutChild),
    }));
    return { eventId: def.id, flagKey: def.flagKey, generalId, childId: child?.id ?? null, options };
}

/** 把選項效果轉成街頭小事結算用的效果（沒有的欄位不帶） */
export function springGiftEffectForSettle(effect: SpringGiftEffect): SpringGiftEffect {
    const out: { -readonly [K in keyof SpringGiftEffect]?: number } = {};
    for (const k of ['silver', 'friendship', 'grain', 'stamina', 'childBond'] as const) {
        if (effect[k]) out[k] = effect[k];
    }
    return out;
}
