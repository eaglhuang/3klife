/**
 * 讀檔逾時守衛（PROG-2-12295）：IndexedDB 被卡住時 session.load() 可能永不回，大廳會停在載入中。
 * 這裡只提供純函式，不依賴 Cocos，可直接在 headless 測試使用。
 */

/** 開場讀檔等待上限（毫秒） */
export const SESSION_LOAD_TIMEOUT_MS = 15000;

export class LoadTimeoutError extends Error {
    constructor(public readonly label: string, public readonly ms: number) {
        super(`[LoadTimeout] ${label} 逾時 ${ms}ms`);
        this.name = 'LoadTimeoutError';
    }
}

export function isLoadTimeoutError(error: unknown): error is LoadTimeoutError {
    return error instanceof LoadTimeoutError;
}

/**
 * 等 task 最多 ms 毫秒。
 * - 時限內完成：回傳 task 結果。
 * - 逾時：reject LoadTimeoutError。逾時後 task 若才回來，結果與錯誤都會被丟棄（只會結算一次）。
 * - task 在時限內丟錯：原樣 reject。
 */
export function withTimeout<T>(task: Promise<T>, ms: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            reject(new LoadTimeoutError(label, ms));
        }, ms);
        task.then(
            (value) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve(value);
            },
            (error: unknown) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                reject(error);
            },
        );
    });
}
