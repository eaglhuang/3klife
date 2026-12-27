/**
 * OutingCardPool — 出巡卡局：標籤引擎與卡池（PROG-2-12582，純邏輯，不 import 'cc'）
 *
 * 資料：assets/resources/data/outing-cards.json（Antigravity 第一版 50 張事件卡）。
 * 規則：伏筆卡的選項授予標籤，揭曉卡的選項要求標籤；符合者為強化選項。
 * 抽卡由種子決定（同種子同結果，讀檔不重抽）；不新增存檔欄位。
 */

export type OutingFamily = 'H' | 'M';
export type OutingRole = 'foreshadow' | 'reveal' | 'single' | 'contrast';

/** 岔路二選一對應的事件卡池（穩行＝日常單張、險行＝伏筆卡） */
export type OutingLaneKind = 'steady' | 'wild';
export const LANE_POOL_ROLE: Record<OutingLaneKind, OutingRole> = { steady: 'single', wild: 'foreshadow' };

export interface OutingOption {
    /** 喝酒、邀舞這類只給成年人 */
    adultOnly?: boolean;
    key: string;
    label: string;
    /** 地區事件的選項翻譯鍵（有才走翻譯，沒有用 label） */
    labelKey?: string;
    /** 原文效果（數值結構化由後續卡處理） */
    effectsText: string;
    grants: string[];
    requires: string[];
}

export interface OutingCard {
    /** 整張卡只給成年人（含它的揭曉配對） */
    adultOnly?: boolean;
    id: string;
    family: OutingFamily | 'T';
    role: OutingRole;
    title: string;
    desc: string;
    /** 地區事件：標題／敘述的翻譯鍵（有才走翻譯，沒有用 title／desc） */
    titleKey?: string;
    descKey?: string;
    /** 地區事件的場景圖（life/scenes 路徑）；沒有就用流派配圖 */
    scene?: string;
    /** 地區事件所屬地區代號；出巡在該地區時優先抽到 */
    region?: string;
    terrain?: string;
    generalName?: string;
    pairWith?: string;
    options: OutingOption[];
    diary?: string;
    /** 反差彩蛋卡專用 */
    taskFamily?: OutingFamily;
    generals?: string[];
    archetype?: string;
}

export interface OutingCardFile { schema: string; cards: OutingCard[] }

export type OptionState = 'boost' | 'neutral';

/** 字串轉 32 位元種子 */
export function hashSeed(s: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
}

/** 確定性亂數（mulberry32），回傳 0～1 */
export function seededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return (((t ^ (t >>> 14)) >>> 0) / 4294967296);
    };
}

export class OutingCardPool {
    private readonly byId = new Map<string, OutingCard>();

    constructor(readonly cards: OutingCard[]) {
        for (const c of cards) {
            if (this.byId.has(c.id)) throw new Error(`OutingCardPool: 重複卡號 ${c.id}`);
            this.byId.set(c.id, c);
        }
        for (const c of cards) {
            if (c.pairWith && !this.byId.has(c.pairWith)) throw new Error(`OutingCardPool: ${c.id} 配對的 ${c.pairWith} 不存在`);
            if (c.options.length === 0) throw new Error(`OutingCardPool: ${c.id} 沒有選項`);
        }
    }

    static fromJson(raw: unknown): OutingCardPool {
        const f = raw as OutingCardFile;
        if (!f || f.schema !== 'outing-cards.v1' || !Array.isArray(f.cards)) throw new Error('OutingCardPool: 不是 outing-cards.v1');
        return new OutingCardPool(f.cards);
    }

    get(id: string): OutingCard | undefined { return this.byId.get(id); }

    ofFamily(family: OutingFamily): OutingCard[] {
        return this.cards.filter(c => c.family === family);
    }
}

/** 選到某選項後新增的標籤（去重） */
export function addTags(active: string[], option: OutingOption): string[] {
    const out = active.slice();
    for (const t of option.grants) if (out.indexOf(t) < 0) out.push(t);
    return out;
}

/** 選項是否被伏筆標籤強化：requires 全部在 active 內才算（無 requires 為一般選項） */
export function optionState(option: OutingOption, active: string[]): OptionState {
    if (option.requires.length === 0) return 'neutral';
    return option.requires.every(t => active.indexOf(t) >= 0) ? 'boost' : 'neutral';
}

export interface PickContext {
    family: OutingFamily;
    /** 本趟已出過的卡號 */
    usedIds: string[];
    /** 本趟 0 起算的段序 */
    stageIndex: number;
    /** 抽卡種子（任務 id + 存檔種子） */
    seed: string;
    /** 岔路指定的事件類型（只影響這一張）；沒有或該類已出完時走預設抽法 */
    role?: OutingRole;
    /** 出巡地區代號；有地區事件時，同類候選先從本地區抽 */
    region?: string;
}

/**
 * 從卡池抽下一張事件卡：
 * 1. 已出的伏筆卡有未出的揭曉配對 → 優先出該揭曉卡。
 * 2. 否則從未出的伏筆卡與單張卡抽。
 * 3. 揭曉卡在配對的伏筆卡未出前不會出現。
 * 找不到時回 null。
 */
export function pickCard(pool: OutingCardPool, ctx: PickContext): OutingCard | null {
    const used = new Set(ctx.usedIds);
    const family = pool.ofFamily(ctx.family).filter(c => !used.has(c.id));
    const pending = family.filter(c => c.role === 'reveal' && c.pairWith && used.has(c.pairWith));
    const fresh = family.filter(c => c.role === 'foreshadow' || c.role === 'single');
    const rand = seededRandom(hashSeed(`${ctx.seed}#${ctx.stageIndex}`));
    // 岔路指定類型：險行（伏筆）仍先出揭曉配對；穩行只抽單張。指定類沒卡時退回預設
    const wanted = ctx.role === 'single' ? fresh.filter(c => c.role === 'single')
        : ctx.role === 'foreshadow' ? fresh.filter(c => c.role === 'foreshadow') : [];
    const preferred = pending.length > 0 && ctx.role !== 'single' ? pending : wanted.length > 0 ? wanted : null;
    // 地區事件優先：候選裡有本地區的卡就只從那些抽（揭曉配對不受影響）
    const local = (list: OutingCard[]): OutingCard[] => {
        if (!ctx.region) return list;
        const mine = list.filter(c => c.region === ctx.region);
        return mine.length > 0 ? mine : list;
    };
    const bucket = preferred === pending ? pending : preferred !== null ? local(preferred) : pending.length > 0 ? pending : local(fresh);
    if (bucket.length === 0) return null;
    return bucket[Math.floor(rand() * bucket.length)];
}

export interface ContrastContext {
    family: OutingFamily;
    /** 隊上武將名字 */
    generalNames: string[];
    /** 隊上武將原型標籤（如 scholar、merchant） */
    archetypes: string[];
}

/** 反差彩蛋：任務流派相同、且隊上有指定武將或原型時可用 */
export function contrastCardsFor(pool: OutingCardPool, ctx: ContrastContext): OutingCard[] {
    return pool.cards.filter(c =>
        c.role === 'contrast'
        && c.taskFamily === ctx.family
        && ((c.generals ?? []).some(g => ctx.generalNames.indexOf(g) >= 0)
            || (c.archetype !== undefined && ctx.archetypes.indexOf(c.archetype) >= 0)));
}
