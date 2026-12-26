/**
 * AmiLetterBagGate — 阿米名帖演出「什麼時候出現」（純函式）。
 * 目前一律關閉。開關、存檔與第一年時點、哪些池算武將池，都改這個檔；呼叫點與畫面不用動。
 * Unity 對照：像一個 static 的 feature flag 判斷。
 */
export type AmiBagMode = 'first' | 'bag';

export interface AmiBagContext {
    readonly poolId: string;
    readonly isDestiny: boolean;
    readonly drawCount: number;
}

/** 'first'＝阿米跌倒、名帖灑地（打贏黃巾當天傍晚）；'bag'＝之後從信袋抽一封或倒出十封；null＝照原樣 */
export function amiBagModeFor(_ctx: AmiBagContext): AmiBagMode | null {
    return null;
}

/** 按「先放著」之後要做的事；回 null 就不出現這顆鈕。第一次十連要等流程端接上才有地方可回 */
export function amiBagLaterFor(mode: AmiBagMode, back: (() => void) | null): (() => void) | null {
    return mode === 'bag' ? back : null;
}
