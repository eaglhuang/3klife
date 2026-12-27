// @spec-source → 頭像框資源歸還（學府離開貼圖未還，2026-12-27 派工）
/**
 * AvatarFaceHold — 頭像框「持有中的頭像」記帳（純邏輯，不依賴 cc）。
 *
 * 規則：
 * - 每次 load 成功即視為持有一次；換人、清空、收起（drop）時必須歸還同一次持有。
 * - 載入中若已被 drop 或換人，載完後立刻歸還，不掛在畫面上。
 * - 同一張頭像重複 show 不再載入（不累加持有次數）。
 */

export interface FaceRef<F> {
    /** 實際載入成功的資源路徑（歸還時用） */
    path: string;
    frame: F;
}

export interface FaceLoader<F> {
    load(id: string): Promise<FaceRef<F> | null>;
    release(ref: FaceRef<F>): void;
}

export class AvatarFaceHold<F> {
    private _ref: FaceRef<F> | null = null;
    private _shownId: string | null = null;
    private _pendingId: string | null = null;
    private _seq = 0;

    constructor(private readonly _loader: FaceLoader<F>) {}

    /** 目前已顯示（已載入完成）的武將 id；尚未載完或已 drop 為 null。 */
    public get shownId(): string | null {
        return this._shownId;
    }

    /** 正在載入中的武將 id（尚未完成）；同一 id 重複 show 不會再載。 */
    public get pendingId(): string | null {
        return this._pendingId;
    }

    /** 目前持有中的頭像數（0 或 1）。測試與除錯用。 */
    public get heldCount(): number {
        return this._ref ? 1 : 0;
    }

    /**
     * 顯示 id。已顯示同一張則不動；否則先歸還舊的，再載入新的。
     * 載入完成且仍是最新要求才呼叫 onReady；過期的結果直接歸還。
     */
    public show(id: string, onReady: (frame: F) => void): void {
        if (id === this._shownId || id === this._pendingId) return;
        this.drop();
        const seq = this._seq;
        this._pendingId = id;
        this._loader.load(id).then((ref) => {
            if (seq !== this._seq) {
                if (ref) this._loader.release(ref);
                return;
            }
            this._pendingId = null;
            if (!ref) return;
            this._ref = ref;
            this._shownId = id;
            onReady(ref.frame);
        }).catch(() => {
            if (seq === this._seq) this._pendingId = null;
        });
    }

    /** 歸還目前持有的頭像，並作廢尚未完成的載入。可重複呼叫。 */
    public drop(): void {
        this._seq += 1;
        const ref = this._ref;
        this._ref = null;
        this._shownId = null;
        this._pendingId = null;
        if (ref) this._loader.release(ref);
    }
}
