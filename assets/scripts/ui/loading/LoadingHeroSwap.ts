// @spec-source → 1227-a 載入頁：下一位載好才換
/**
 * LoadingHeroSwap — 兩層立繪輪流用：下一位先載在背後那層，載好才換到前面。
 * 同時只載一位；reset() 之後晚到的結果作廢（圖由各層的 clear() 歸還）。純 TS，不依賴 cc。
 */
import type { GeneralArtKind } from '../core/GeneralArt';

export interface HeroLayer {
    show(id: string, kind: GeneralArtKind): Promise<void>;
    clear(): void;
}

export class LoadingHeroSwap<L extends HeroLayer> {
    private _front: L;
    private _back: L;
    private _pending: string | null = null;
    private _ready: string | null = null;
    private _generation = 0;
    public onReady: ((id: string) => void) | null = null;

    constructor(a: L, b: L) {
        this._front = a;
        this._back = b;
    }

    get front(): L { return this._front; }
    get back(): L { return this._back; }

    /** 在背後那層載這位；正在載別位時不理 */
    async prepare(id: string, kind: GeneralArtKind): Promise<void> {
        if (this._pending !== null || this._ready === id) return;
        this._pending = id;
        this._ready = null;
        const generation = this._generation;
        await this._back.show(id, kind).catch(() => undefined);
        if (generation !== this._generation) return;
        this._pending = null;
        this._ready = id;
        this.onReady?.(id);
    }

    /** 這位載好了就換到前面並回 true；否則什麼都不動 */
    commit(id: string): boolean {
        if (this._ready !== id) return false;
        this._ready = null;
        [this._front, this._back] = [this._back, this._front];
        return true;
    }

    /** 兩層都歸還 */
    reset(): void {
        this._generation += 1;
        this._pending = null;
        this._ready = null;
        this._front.clear();
        this._back.clear();
    }
}
