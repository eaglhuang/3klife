// @spec-source → 主戰場UI規格書.md §4.6 戰場提示／橫幅層級優先序（doc_ui_0001，PROG-2-10331）
/**
 * BattleOverlayPriority — 戰場提示與橫幅的層級優先序（純邏輯，不依賴 cc）。
 *
 * 規則資料在 assets/resources/data/battle-overlay-priority.json（rank 越大越優先），這裡不寫死順序。
 * 各橫幅開播時 claim(層級, 時長)，播完 release；提示條只問「有沒有更高層在播」，
 * 有就先存著、等高層播完再接著播，不互蓋、不閃爍。
 * 比對只看 rank，所以日後新增層級只改 JSON。
 *
 * Unity 對照：像 UI 的 Canvas sortingOrder 加一個「誰在播」的登記簿，顯示端自己決定要讓路還是排隊。
 */
import priorityData from '../../../resources/data/battle-overlay-priority.json';
import type { RatioRect } from '../data/BattleBannerLayoutData';

export interface OverlayLayerDef { id: string; rank: number; label?: string }

export interface BattleOverlayConfig {
    layers: OverlayLayerDef[];
    /** 高層剛播完到低層恢復之間的緩衝（毫秒）：連續兩條高層橫幅之間不讓提示條閃出來 */
    settleMs: number;
    /** 被高層壓下去的提示淡出秒數 */
    holdFadeSec: number;
    importantDim: { alpha: number; clearReserved: string[] };
}

export const BATTLE_OVERLAY_CONFIG: Readonly<BattleOverlayConfig> = Object.freeze(priorityData as BattleOverlayConfig);

export interface OverlayClaimEvent { layer: string; endMs: number }

/** 全屏劇情演出層（首敗援兵、敵將遺言）：rank 高於勝敗，演出期間所有橫幅與提示讓路 */
export const FULLSCREEN_STORY_LAYER = 'fullscreenStory';

export class BattleOverlayArbiter {
    private readonly rank = new Map<string, number>();
    private readonly active = new Map<string, number>();
    private readonly listeners = new Set<(e: OverlayClaimEvent) => void>();
    private readonly releaseListeners = new Set<(layer: string) => void>();

    constructor(public readonly config: Readonly<BattleOverlayConfig> = BATTLE_OVERLAY_CONFIG) {
        config.layers.forEach((l) => this.rank.set(l.id, l.rank));
    }

    /** 層級的 rank；JSON 沒登記的層一律 0（最低） */
    rankOf(layer: string): number { return this.rank.get(layer) ?? 0; }

    /** 這層開播：到 nowMs + durationMs 前視為占用（重複 claim 取較晚的結束時間） */
    claim(layer: string, nowMs: number, durationMs: number): void {
        if (!this.rank.has(layer) || !(durationMs > 0)) return;
        const endMs = Math.max(this.active.get(layer) ?? 0, nowMs + durationMs);
        this.active.set(layer, endMs);
        // 轉成陣列再走：Set 直接展開在 Cocos 內建 Babel（寬鬆模式）會變成 [Set]，呼叫時才爆
        Array.from(this.listeners).forEach((cb) => cb({ layer, endMs }));
    }

    /** 全屏演出開始：占用到收尾為止（結束時間為無限），低層橫幅與提示條一律讓路；收尾前一定要 release */
    claimOpen(layer: string): void {
        if (!this.rank.has(layer)) return;
        this.active.set(layer, Number.POSITIVE_INFINITY);
        Array.from(this.listeners).forEach((cb) => cb({ layer, endMs: Number.POSITIVE_INFINITY }));
    }

    /**
     * 跑一段全屏演出：開始前占用、結束（不論正常或拋錯）都釋放，避免占用卡死把之後的橫幅與提示全擋住。
     */
    async holdOpen<T>(layer: string, run: () => Promise<T>): Promise<T> {
        this.claimOpen(layer);
        try {
            return await run();
        } finally {
            this.release(layer);
        }
    }

    /** 這層提早播完（有實際占用時才通知釋放訂閱者，讓被延後的橫幅與提示重新判斷） */
    release(layer: string): void {
        if (!this.active.delete(layer)) return;
        Array.from(this.releaseListeners).forEach((cb) => cb(layer));
    }

    /** 比 layer 更高、且還在播的層當中最晚結束的時間（含緩衝）；沒有擋它的回傳 0 */
    blockedUntilMs(layer: string, nowMs: number): number {
        const r = this.rankOf(layer);
        let until = 0;
        this.active.forEach((endMs, id) => {
            if (this.rankOf(id) > r && endMs > nowMs) until = Math.max(until, endMs + this.config.settleMs);
        });
        return until;
    }

    /** 目前擋住 layer 的最高層；沒人擋回傳 null */
    blockerOf(layer: string, nowMs: number): string | null {
        const r = this.rankOf(layer);
        let best: string | null = null;
        this.active.forEach((endMs, id) => {
            if (this.rankOf(id) > r && endMs > nowMs && (best === null || this.rankOf(id) > this.rankOf(best))) best = id;
        });
        return best;
    }

    /** 這層橫幅想現在開播：要先等多久（毫秒）才不會蓋到更高層；沒人擋回傳 0 */
    startDelayMs(layer: string, nowMs: number): number {
        const until = this.blockedUntilMs(layer, nowMs);
        return until > nowMs ? until - nowMs : 0;
    }

    /** 招式名這個時間點能不能上場：整場已結算（resultSeen）或更高層（勝敗）在場就不行，直接丟棄不排隊 */
    admitsSkillName(nowMs: number, resultSeen: boolean): boolean {
        return !resultSeen && this.blockerOf('skillBanner', nowMs) === null;
    }

    /** 還在播的層，由高到低 */
    activeLayers(nowMs: number): string[] {
        const ids: string[] = [];
        this.active.forEach((endMs, id) => { if (endMs > nowMs) ids.push(id); });
        return ids.sort((a, b) => this.rankOf(b) - this.rankOf(a));
    }

    /** 有新的高層開播時通知（提示條據此讓路）；回傳取消訂閱函式 */
    subscribe(cb: (e: OverlayClaimEvent) => void): () => void {
        this.listeners.add(cb);
        return () => { this.listeners.delete(cb); };
    }

    /** 有層級釋放時通知（被全屏演出延後的橫幅與提示據此重新判斷）；回傳取消訂閱函式 */
    subscribeRelease(cb: (layer: string) => void): () => void {
        this.releaseListeners.add(cb);
        return () => { this.releaseListeners.delete(cb); };
    }

    /** 戰場重開時清空登記簿（保留訂閱） */
    reset(): void { this.active.clear(); }

    /** 從排隊中的項目挑下一個要播的：rank 高者優先，同 rank 先進先出；回傳索引，空陣列回傳 -1 */
    pickNextIndex<T>(items: readonly T[], layerOf: (item: T) => string): number {
        let best = -1;
        for (let i = 0; i < items.length; i += 1) {
            if (best < 0 || this.rankOf(layerOf(items[i])) > this.rankOf(layerOf(items[best]))) best = i;
        }
        return best;
    }
}

/**
 * 一句提示屬於哪一層：重要提示最優先；呼叫端指定軍師提示就走軍師層；其餘是一般提示條。
 * 層級 id 以 JSON 為準（importantToast／strategistHint／normalToast）。
 */
export function toastLayerOf(level: string | undefined, hint?: string): string {
    if (level === 'important') return 'importantToast';
    return hint === 'strategistHint' ? 'strategistHint' : 'normalToast';
}

let shared: BattleOverlayArbiter | null = null;

/** 戰場共用的登記簿（橫幅與提示條都用同一個） */
export function battleOverlayArbiter(): BattleOverlayArbiter {
    if (!shared) shared = new BattleOverlayArbiter();
    return shared;
}

/** 測試用：換掉共用登記簿；傳 null 還原預設 */
export function setBattleOverlayArbiterForTest(arbiter: BattleOverlayArbiter | null): void {
    shared = arbiter;
}

function subtractRect(src: RatioRect, cut: RatioRect): RatioRect[] {
    const x0 = Math.max(src.x, cut.x);
    const y0 = Math.max(src.y, cut.y);
    const x1 = Math.min(src.x + src.width, cut.x + cut.width);
    const y1 = Math.min(src.y + src.height, cut.y + cut.height);
    if (x0 >= x1 || y0 >= y1) return [src];
    const out: RatioRect[] = [];
    if (y0 > src.y) out.push({ x: src.x, y: src.y, width: src.width, height: y0 - src.y });
    if (y1 < src.y + src.height) out.push({ x: src.x, y: y1, width: src.width, height: src.y + src.height - y1 });
    if (x0 > src.x) out.push({ x: src.x, y: y0, width: x0 - src.x, height: y1 - y0 });
    if (x1 < src.x + src.width) out.push({ x: x1, y: y0, width: src.x + src.width - x1, height: y1 - y0 });
    return out;
}

/**
 * 暗幕要塗的區塊：整個畫面扣掉不可蓋住的 HUD 保留區（比例座標，左上原點）。
 * 這樣重要提示的暗幕不會把標題列、資源列、敵情等關鍵資訊壓暗。
 */
export function dimRectsExcluding(clear: readonly RatioRect[]): RatioRect[] {
    let rects: RatioRect[] = [{ x: 0, y: 0, width: 1, height: 1 }];
    for (const cut of clear) rects = rects.flatMap((r) => subtractRect(r, cut));
    return rects.filter((r) => r.width > 1e-6 && r.height > 1e-6);
}
