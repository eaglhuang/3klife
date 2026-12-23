/**
 * LifeSideGainBook.ts — 副玩法（打工、聽書、煮菜、店面消費）每季次數（純邏輯，不依賴 cc）
 *
 * 這些玩法不走 LifeSkillPracticeQuota（不扣練習次數），但每季有上限，離開大街或讀檔都不能歸零。
 * 計數放在 GameSession，存檔欄位 lifeSeasonCounts（選填，PROG-2-12690；總 PM 12/22 核可）：
 *   { season: 12, counts: { "liu-bei": { cooking: 6, "listen:edu_academy": 2, workshop: 4, "consume:mkt_grocery": 1 } } }
 * season＝totalSeasonsElapsed；與現在的季不同就整包當 0，換季後第一次使用時覆寫，不會越存越大。
 * 單位由呼叫端決定（打工用行動點，其餘用次數）。
 */

export type SideGainSource = 'workshop' | 'cooking' | `listen:${string}` | `consume:${string}`;

/** 存檔格式（頂層欄位 lifeSeasonCounts） */
export interface LifeSeasonCountsSave {
    season: number;
    counts: Record<string, Record<string, number>>;
}

const MAX_COUNT = 999;
const SOURCE_RE = /^(workshop|cooking|(listen|consume):[A-Za-z0-9_-]{1,64})$/;
const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];

function plainObject(v: unknown): Record<string, unknown> | null {
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
}

/** 讀檔清洗：不認得的項目、不是 1～999 整數的值都丟掉；沒有任何有效計數回 null（不寫欄位） */
export function normalizeLifeSeasonCounts(raw: unknown): LifeSeasonCountsSave | null {
    const root = plainObject(raw);
    const rows = root ? plainObject(root.counts) : null;
    if (!root || !rows) return null;
    const season = root.season;
    if (typeof season !== 'number' || !Number.isInteger(season) || season < 0) return null;
    const counts: Record<string, Record<string, number>> = {};
    for (const gid of Object.keys(rows)) {
        const row = plainObject(rows[gid]);
        if (!gid || !row || UNSAFE_KEYS.indexOf(gid) >= 0) continue;
        const clean: Record<string, number> = {};
        for (const src of Object.keys(row)) {
            const n = row[src];
            if (SOURCE_RE.test(src) && typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_COUNT) clean[src] = n;
        }
        if (Object.keys(clean).length > 0) counts[gid] = clean;
    }
    return Object.keys(counts).length > 0 ? { season, counts } : null;
}

export class LifeSideGainBook {
    private season = -1;
    private counts: Record<string, Record<string, number>> = {};

    /** 本季該武將該來源已用量；換季後讀到的一律為 0 */
    used(season: number, generalId: string, source: SideGainSource): number {
        if (!generalId || this.season !== season) return 0;
        const row = Object.prototype.hasOwnProperty.call(this.counts, generalId) ? this.counts[generalId] : undefined;
        return row?.[source] ?? 0;
    }

    /** 還能用多少（下限 0） */
    remaining(season: number, generalId: string, source: SideGainSource, limit: number): number {
        return Math.max(0, Math.floor(limit) - this.used(season, generalId, source));
    }

    /** 再花 units 會不會超過上限；units 不是正數或武將 id 為空一律不行 */
    canSpend(season: number, generalId: string, source: SideGainSource, limit: number, units: number): boolean {
        if (!generalId || !(units > 0)) return false;
        return this.used(season, generalId, source) + units <= Math.floor(limit);
    }

    /** 記一筆用量；非正數或武將 id 為空時不動。季別換了就先清掉舊季的計數 */
    spend(season: number, generalId: string, source: SideGainSource, units: number): void {
        if (!generalId || UNSAFE_KEYS.indexOf(generalId) >= 0 || !(units > 0)) return;
        if (this.season !== season) {
            this.season = season;
            this.counts = {};
        }
        const row = this.counts[generalId] ?? (this.counts[generalId] = {});
        row[source] = Math.min(MAX_COUNT, (row[source] ?? 0) + units);
    }

    /** 清空（開新局） */
    reset(): void {
        this.season = -1;
        this.counts = {};
    }

    /** 寫檔：只寫目前這一季；沒有計數回 null（不寫欄位） */
    snapshot(season: number): LifeSeasonCountsSave | null {
        return this.season === season ? normalizeLifeSeasonCounts({ season, counts: this.counts }) : null;
    }

    /** 讀檔：整包換成存檔內容（缺欄位或格式不對＝清空） */
    restore(raw: unknown): void {
        const save = normalizeLifeSeasonCounts(raw);
        this.season = save ? save.season : -1;
        this.counts = save ? save.counts : {};
    }
}

/** 還能不能再來一次：已用量未達上限才開放（上限取整數；0 次就是全部關閉） */
export function sideGainOpen(used: number, limit: number): boolean {
    return used < Math.floor(limit);
}
