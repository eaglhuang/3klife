/**
 * Y2SpringGifts — 第 2 年春季 3 件小事（純邏輯，不依賴 cc）
 *
 * 規格來源：docs/遊戲規格文件/系統規格書/第2年四季_12件小事_開工規格頁_v1.md（Y2-SP-01～03）。
 * 1228 裁定（覆蓋規格細節）：
 *  - 三件都接在大街現有隨機小事入口（同一彈窗與按鈕）；每季最多出一件，三件各只給一次。
 *  - 街坊交情對象：當下在場（在城）、好感最低的一位我方武將，畫面顯示名字；沒人在場就把交情改成銀兩 20。
 *    SP-02、SP-03 照此規則入帳；SP-01 的交情給出場武將。
 *  - SP-03 體力照扣（扣的是交情對象的體力）；體力不足該選項灰掉並說明原因。
 *  - SP-01 替補篩武系，沒有武系就用武力最高的人（由呼叫端排好 fallbackGeneralIds）。
 *  - 精力、心情沒有結算埠，規格裡的精力／心情欄位本模組不處理。
 * 旗標用既有 storyMeta.flags，鍵帶年季（flag_y2_sp_*）；旗標已寫入＝這件已給過。
 * 單件交情上限 8、單件親子上限 3（規格共用硬規格）。
 * 不負責：畫面、台詞（只給鍵）、扣款與入帳（呼叫端用 applyStreetEventOutcome）。
 * 1229 補：交情對象的年齡帶進 offer（targetMinor，未滿 18 或年齡不明＝未成年，走 AdultGate 同一規則）；
 * 同一武將同一季交情上限 20（SpringFriendshipSeasonLedger）。
 */
import { isAdultAge } from '../../shared/rules/AgeGate';

export interface SpringGiftEffect {
    /** 銀兩（正＝得到，負＝花費） */
    readonly silver?: number;
    /** 交情（對交情對象／出場武將） */
    readonly friendship?: number;
    /** 軍糧（正＝入帳，負＝花費） */
    readonly grain?: number;
    /** 體力（對交情對象／出場武將，負＝消耗） */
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
    /** 出場武將候選（依序，先在城者優先）；空陣列且 visitor=false＝不需出場武將 */
    readonly generalIds: readonly string[];
    /** 是否有出場武將（SP-01 true：交情與體力給出場武將） */
    readonly visitor: boolean;
    /** 孩子最低年齡；不合格走無子版 */
    readonly childMinAge: number;
    readonly options: readonly SpringGiftOptionDef[];
}

/** 單件交情上限（規格共用硬規格） */
export const SPRING_GIFT_FRIENDSHIP_CAP = 8;
/** 單件親子上限（規格共用硬規格） */
export const SPRING_GIFT_CHILD_BOND_CAP = 3;
/** 沒有交情對象（沒人在場）時，交情改給的銀兩 */
export const SPRING_GIFT_NO_TARGET_SILVER = 20;
/** 同一武將同一季交情上限（春季件累計；1229 裁定） */
export const SPRING_GIFT_SEASON_FRIENDSHIP_CAP = 20;

export const Y2_SPRING_GIFTS: readonly SpringGiftDef[] = [
    {
        id: 'Y2-SP-01',
        flagKey: 'flag_y2_sp_spear_mark',
        generalIds: ['zhao-yun'],
        visitor: true,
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
        visitor: false,
        childMinAge: 0,
        options: [
            { id: 'A', withChild: { silver: -40, friendship: 5 }, withoutChild: { silver: -40, friendship: 5 } },
            { id: 'B', withChild: { silver: 40 }, withoutChild: { silver: 40 } },
        ],
    },
    {
        id: 'Y2-SP-03',
        flagKey: 'flag_y2_sp_kite_branch',
        generalIds: [],
        visitor: false,
        childMinAge: 6,
        options: [
            { id: 'A', withChild: { stamina: -10, childBond: 3 }, withoutChild: { stamina: -10, friendship: 4 } },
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
    /** 出場武將替補池（依序，呼叫端排好：武系優先、再武力高者）；SP-01 用 */
    readonly fallbackGeneralIds?: readonly string[];
    /** 當下在場（在城）的我方武將 id；街坊交情對象從這裡挑 */
    readonly presentGeneralIds?: readonly string[];
    /** 好感（FriendshipService.get）；交情對象取最低者 */
    readonly affinityOf?: (generalId: string) => number;
    /** 實際年齡（GameSession.actualAgeOf）；交情對象未成年時走 reply_young 台詞；省略＝年齡不明＝未成年 */
    readonly ageOf?: (generalId: string) => number | undefined;
}

export interface SpringGiftOffer {
    readonly eventId: SpringGiftDef['id'];
    readonly flagKey: string;
    /** 出場武將（SP-01）；SP-02、SP-03 為 null */
    readonly generalId: string | null;
    /** 交情對象（SP-01 為出場武將；SP-02、SP-03 為在場好感最低者）；沒人在場為 null */
    readonly targetId: string | null;
    /** 交情對象是否未成年（未滿 18 或年齡不明）；沒有交情對象時為 false */
    readonly targetMinor: boolean;
    /** 合格孩子；沒有就是 null（無子版） */
    readonly childId: string | null;
    /** 選項效果（已依有無孩子選版、已套上限、已換成交情對象／銀兩 20） */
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

/** 本季（春）是否已有任一件春季小事給過：每季最多一件 */
export function springGiftSeasonTaken(flagSet: (key: string) => boolean): boolean {
    return Y2_SPRING_GIFTS.some((d) => flagSet(d.flagKey));
}

/** 仇敵＝好感 ≤ -20，不列入交情對象（不新增欄位，以好感判定） */
export const SPRING_GIFT_ENEMY_AFFINITY = -20;

/** 街坊交情對象：在場、在城、非仇敵者中好感最低的一位（同分取列表前者）；沒有回 null */
export function pickNeighborTarget(ctx: SpringGiftContext): string | null {
    const aff = ctx.affinityOf ?? (() => 0);
    const present = (ctx.presentGeneralIds ?? []).filter((id) => ctx.generalInCity(id) && aff(id) > SPRING_GIFT_ENEMY_AFFINITY);
    if (present.length === 0) return null;
    let best = present[0];
    for (const id of present) if (aff(id) < aff(best)) best = id;
    return best;
}

/**
 * 交情對象與體力的換算：沒有對象時交情改銀兩 20、體力不扣；
 * 每個選項至少要有一項回饋（沒有就補銀兩 20），不可白扣。
 */
function settleTargetEffect(effect: SpringGiftEffect, hasTarget: boolean): SpringGiftEffect {
    const out: { -readonly [K in keyof SpringGiftEffect]: SpringGiftEffect[K] } = { ...effect };
    let converted = false;
    if (!hasTarget) {
        if ((out.friendship ?? 0) !== 0) {
            out.silver = (out.silver ?? 0) + SPRING_GIFT_NO_TARGET_SILVER;
            delete out.friendship;
            converted = true;
        }
        // 體力花費沒有對象可扣：改補銀兩 20（SP-03 規定），並說明給誰、為什麼
        if (out.stamina !== undefined) {
            if (!converted) out.silver = (out.silver ?? 0) + SPRING_GIFT_NO_TARGET_SILVER;
            delete out.stamina;
            converted = true;
        }
    }
    const rewarded = converted || (out.silver ?? 0) > 0 || (out.grain ?? 0) > 0 || (out.friendship ?? 0) > 0 || (out.childBond ?? 0) > 0;
    if (!rewarded) out.silver = (out.silver ?? 0) + SPRING_GIFT_NO_TARGET_SILVER;
    return out;
}

/**
 * 解析這件小事現在能不能出、出場人與交情對象是誰、選項效果。
 * 旗標已寫入（這件或本季其他件已給過）、需要的出場武將全不在城、或定義不存在 → null（本件不出）。
 */
export function resolveSpringGift(eventId: string, ctx: SpringGiftContext): SpringGiftOffer | null {
    const def = springGiftDefOf(eventId);
    if (!def || ctx.flagSet(def.flagKey) || springGiftSeasonTaken(ctx.flagSet)) return null;
    let generalId: string | null = null;
    if (def.visitor) {
        const pool = [...def.generalIds, ...(ctx.fallbackGeneralIds ?? [])];
        generalId = pool.find((id) => ctx.generalInCity(id)) ?? null;
        if (!generalId) return null;
    }
    const targetId = def.visitor ? generalId : pickNeighborTarget(ctx);
    const child = ctx.children.find((c) => c.age >= def.childMinAge) ?? null;
    const hasTarget = targetId !== null;
    const options = def.options.map((o) => ({
        id: o.id,
        effect: settleTargetEffect(capSpringGiftEffect(child ? o.withChild : o.withoutChild), hasTarget),
    }));
    const targetMinor = targetId !== null && !isAdultAge(ctx.ageOf?.(targetId));
    return { eventId: def.id, flagKey: def.flagKey, generalId, targetId, targetMinor, childId: child?.id ?? null, options };
}

/** 把選項效果轉成街頭小事結算用的效果（沒有的欄位不帶） */
export function springGiftEffectForSettle(effect: SpringGiftEffect): SpringGiftEffect {
    const out: { -readonly [K in keyof SpringGiftEffect]?: number } = {};
    for (const k of ['silver', 'friendship', 'grain', 'stamina', 'childBond'] as const) {
        if (effect[k]) out[k] = effect[k];
    }
    return out;
}

/** 體力夠不夠付這個選項（交情對象體力現值＋體力效果 ≥ 0）；沒有體力花費的選項一律夠 */
export function springGiftStaminaOk(effect: SpringGiftEffect, vitality: number): boolean {
    return (effect.stamina ?? 0) >= 0 || vitality + (effect.stamina ?? 0) >= 0;
}

/**
 * 春季交情季上限帳：同一武將同一季的春季件交情累計，不超過 SPRING_GIFT_SEASON_FRIENDSHIP_CAP。
 * seasonOf 為可注入的季別取得函式（正式＝GameClock 的 totalSeasonsElapsed）。
 * TODO(friendshipSeason)：目前只在記憶體內，存檔欄位 friendshipSeason（選填）尚未加入；
 * 欄位定案後，存讀要帶這本帳，讀檔時季別不同就視為歸零。本帳不寫 SAVE_VERSION。
 */
export class SpringFriendshipSeasonLedger {
    private _seasonOf: () => number;
    private _gains: Map<string, { season: number; total: number }> = new Map();

    constructor(seasonOf: () => number = () => 0) {
        this._seasonOf = seasonOf;
    }

    /** 換掉季別來源（測試 stub 或之後接存檔用） */
    public setSeasonSource(seasonOf: () => number): void {
        this._seasonOf = seasonOf;
    }

    /** 本季已累計的春季交情 */
    public gainedThisSeason(generalId: string): number {
        const rec = this._gains.get(generalId);
        return rec && rec.season === this._seasonOf() ? rec.total : 0;
    }

    /** 這次最多還能給的交情（只夾正值；負值原樣回傳） */
    public allowedGain(generalId: string, delta: number): number {
        if (delta <= 0) return delta;
        return Math.max(0, Math.min(delta, SPRING_GIFT_SEASON_FRIENDSHIP_CAP - this.gainedThisSeason(generalId)));
    }

    /** 入帳後記帳（只記正值） */
    public record(generalId: string, delta: number): void {
        if (!generalId || delta <= 0) return;
        const season = this._seasonOf();
        this._gains.set(generalId, { season, total: this.gainedThisSeason(generalId) + delta });
    }
}
