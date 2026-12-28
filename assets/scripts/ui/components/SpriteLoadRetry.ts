/**
 * SpriteLoadRetry — 圖片（卡圖）載入失敗時的重試規則（純邏輯，不依賴引擎，方便測試）。
 * 失敗後依序等 300／900／2700 毫秒再試，最多重試 3 次（含第一次共 4 次）；
 * 每次等待前後都檢查 isCancelled，離場後就不再呼叫 load。
 */
export const SPRITE_RETRY_DELAYS_MS: readonly number[] = [300, 900, 2700];

export interface SpriteRetryOptions {
    delays?: readonly number[];
    /** 等待指定毫秒（由呼叫端提供；離場時呼叫端負責讓未完成的等待提早結束） */
    wait: (ms: number) => Promise<void>;
    /** 是否已取消（例如元件已銷毀／已離開戰場） */
    isCancelled: () => boolean;
}

export async function loadSpriteWithRetry<T>(
    load: () => Promise<T | null | undefined>,
    opts: SpriteRetryOptions,
): Promise<T | null> {
    const delays = opts.delays ?? SPRITE_RETRY_DELAYS_MS;
    for (let attempt = 0; ; attempt++) {
        if (opts.isCancelled()) return null;
        let result: T | null | undefined = null;
        try {
            result = await load();
        } catch {
            result = null;
        }
        if (result) return result;
        if (attempt >= delays.length) return null;
        await opts.wait(delays[attempt]);
        if (opts.isCancelled()) return null;
    }
}
