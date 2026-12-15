// @spec-source → 載入畫面先載完語系再切場景；PROG-2-12337（面板在語系未載完時畫出鍵名）
/**
 * I18nPreload — 切到大廳／戰場之前先把當前語系字串載完（純邏輯，不依賴 cc，可單元測試）
 *
 * 做法：載入畫面預載場景時並行呼叫；最多等 timeoutMs（預設 3 秒），失敗或逾時都照常進場景，
 *       逾時的載入會在背景繼續，載完由 I18nSystem.onLocaleChanged 通知各面板重畫。
 */
export interface I18nPreloadPort {
    readonly isLoaded: boolean;
    ensureLoaded(): Promise<void>;
}

export type I18nPreloadResult = 'already' | 'loaded' | 'timeout' | 'failed';

export const I18N_PRELOAD_TIMEOUT_MS = 3000;

export async function preloadLocaleBeforeScene(
    i18n: I18nPreloadPort,
    timeoutMs: number = I18N_PRELOAD_TIMEOUT_MS,
    onWarn?: (message: string, error?: unknown) => void,
): Promise<I18nPreloadResult> {
    if (i18n.isLoaded) return 'already';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs); });
    const load = i18n.ensureLoaded().then(
        () => {
            if (i18n.isLoaded) return 'loaded' as const;
            onWarn?.('[I18nPreload] 語系字串沒載到，照常進入場景');
            return 'failed' as const;
        },
        (error: unknown) => { onWarn?.('[I18nPreload] 語系字串載入失敗，照常進入場景', error); return 'failed' as const; },
    );
    const result = await Promise.race([load, timeout]);
    if (timer !== undefined) clearTimeout(timer);
    if (result === 'timeout') onWarn?.(`[I18nPreload] 語系字串 ${timeoutMs}ms 內未載完，先進入場景，載完後由訂閱者重畫`);
    return result;
}
