/**
 * 時間與亂數的注入點（doc_spec_1621 第 2 章：測試一律注入 clock，不直接呼叫 Date.now）。
 */
export interface Clock {
    now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };

/** 回傳 [0, 1) 的亂數；正式環境用 crypto.getRandomValues（SRV-10 第 4.3 節） */
export type RandomSource = () => number;

export const cryptoRandom: RandomSource = () => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x1_0000_0000;
};
