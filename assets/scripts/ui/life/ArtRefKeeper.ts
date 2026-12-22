/**
 * ArtRefKeeper — 面板自己借的場景圖，借一次還一次（純邏輯，不依賴 cc）。
 *
 * 用在生活圈城市地圖：永久圖（紙底、地圖）整個面板關閉才還；景點圖只留「目前＋上一張」，
 * 更早的立刻還掉。只對自己 addRef 過的圖 decRef，別的畫面（例如 LifeProtoScene 底圖）自己那份引用不受影響。
 */
export interface RefCounted {
    addRef(): unknown;
    decRef(autoRelease?: boolean): unknown;
}

export class ArtRefKeeper<T extends RefCounted = RefCounted> {
    private readonly permanent = new Map<string, T>();
    /** 景點圖，最舊的在前 */
    private readonly recent: Array<{ path: string; frame: T }> = [];

    public constructor(private readonly keepRecent = 2) {}

    /** 收下一張圖（借 +1）。同一路徑重複收下只算一次。回傳因超量被還掉的路徑。 */
    public adopt(path: string, frame: T, permanent = false): string[] {
        if (permanent) {
            if (!this.permanent.has(path)) { frame.addRef(); this.permanent.set(path, frame); }
            return [];
        }
        const idx = this.recent.findIndex((e) => e.path === path);
        if (idx >= 0) {
            const [entry] = this.recent.splice(idx, 1);
            this.recent.push(entry); // 再次看到：視為最新
        } else if (!this.permanent.has(path)) {
            frame.addRef();
            this.recent.push({ path, frame });
        }
        const dropped: string[] = [];
        while (this.recent.length > this.keepRecent) {
            const old = this.recent.shift()!;
            old.frame.decRef();
            dropped.push(old.path);
        }
        return dropped;
    }

    /** 沒被收下的圖（面板已換頁／關閉才載完）：讓它在沒人持有時可被釋放，有人持有時什麼都不做 */
    public discard(frame: T): void {
        frame.addRef();
        frame.decRef();
    }

    public heldCount(): number { return this.permanent.size + this.recent.length; }

    public has(path: string): boolean {
        return this.permanent.has(path) || this.recent.some((e) => e.path === path);
    }

    public releaseAll(): void {
        for (const f of this.permanent.values()) f.decRef();
        this.permanent.clear();
        for (const e of this.recent) e.frame.decRef();
        this.recent.length = 0;
    }
}
