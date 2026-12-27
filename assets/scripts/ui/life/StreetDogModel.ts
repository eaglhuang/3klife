/**
 * StreetDogModel — 大街上的大黃犬（純邏輯，不依賴 cc）
 *
 *  - 點了只晃一晃（搖尾巴），再冒一句叫聲；字串走 i18n 鍵，沒有譯文就只晃、不出字；
 *  - 大小不大於武將頭（頭的直徑為上限）。
 */

/** 素材路徑（texture 子資源）：life/street/npc_animals/yellow_dog_chibi.png */
export const STREET_DOG_TEXTURE = 'life/street/npc_animals/yellow_dog_chibi/texture';
/** 叫聲的 i18n 鍵（翻譯申請檔 i18n-requests/life-residents-1227.json） */
export const STREET_DOG_BARK_KEY = 'ui.life.street_dog.bark';

/** 素材原圖比例（384 × 512） */
const ASPECT_W = 384;
const ASPECT_H = 512;
const SIZE_RATIO = 0.9;
export const STREET_DOG_WAG_SEC = 0.6;
export const STREET_DOG_WAG_TIMES = 3;
const WAG_DEG = 10;
export const STREET_DOG_BUBBLE_SEC = 1.4;

/** 狗的高度：武將頭直徑的 0.9 倍（一定不大於武將頭） */
export function streetDogHeight(headDiameter: number): number {
    return Math.max(1, Math.round(headDiameter * SIZE_RATIO));
}

export function streetDogWidth(height: number): number {
    return Math.round((height * ASPECT_W) / ASPECT_H);
}

/** 叫聲文字；沒有譯文（回傳鍵本身）就回 null，不出字 */
export function streetDogBark(translate: (key: string) => string): string | null {
    const text = translate(STREET_DOG_BARK_KEY);
    return text && text !== STREET_DOG_BARK_KEY ? text : null;
}

/** 點擊後的動畫與泡泡狀態；不管畫面，只給角度與是否顯示泡泡 */
export class StreetDogState {
    private wagAt = -1;
    private bubbleAt = -1;

    /** 被點到：開始晃尾巴；泡泡一起開（有沒有字由呼叫端決定） */
    public tap(): void {
        this.wagAt = 0;
        this.bubbleAt = 0;
    }

    public tick(dt: number): void {
        if (this.wagAt >= 0) {
            this.wagAt += dt;
            if (this.wagAt >= STREET_DOG_WAG_SEC) this.wagAt = -1;
        }
        if (this.bubbleAt >= 0) {
            this.bubbleAt += dt;
            if (this.bubbleAt >= STREET_DOG_BUBBLE_SEC) this.bubbleAt = -1;
        }
    }

    /** 目前的搖尾角度（度）；沒在晃就是 0 */
    public angle(): number {
        if (this.wagAt < 0) return 0;
        return Math.sin((this.wagAt / STREET_DOG_WAG_SEC) * Math.PI * 2 * STREET_DOG_WAG_TIMES) * WAG_DEG;
    }

    public bubbleOn(): boolean {
        return this.bubbleAt >= 0;
    }
}
