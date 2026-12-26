// @spec-source → 1226-f 新版提示
/**
 * 新版提示的時機與順序（不依賴 cc）：大廳忙（典禮、換季彈窗、開著別的畫面）時不跳、之後再試；
 * 按重新整理時再確認一次、先存檔，存檔失敗就不重整。
 */

/** 大廳忙的時候隔多久再看一次 */
export const BUILD_UPDATE_RETRY_MS = 5000;

export interface BuildUpdatePromptPorts {
    pendingId(): Promise<string | null>;
    dismiss(id: string): void;
    canShow(): boolean;
    /** 畫出確認窗 */
    show(onReload: () => void, onLater: () => void): void;
    /** 重整前存檔；false＝沒存成 */
    save(): Promise<boolean>;
    reload(): void;
    setTimer(fn: () => void, ms: number): unknown;
    clearTimer(handle: unknown): void;
}

export function createBuildUpdatePromptFlow(ports: BuildUpdatePromptPorts): { check(): Promise<void>; dispose(): void } {
    let active = true;
    let showing = false;
    let timer: unknown = null;
    const retry = (): void => {
        if (!active || timer !== null) return;
        timer = ports.setTimer(() => { timer = null; void check(); }, BUILD_UPDATE_RETRY_MS);
    };
    const onReload = async (): Promise<void> => {
        // 窗開著的期間可能跳出典禮或換季彈窗
        if (ports.canShow() && await ports.save() && active && ports.canShow()) {
            ports.reload();
            return;
        }
        showing = false;
        retry();
    };
    const check = async (): Promise<void> => {
        const id = await ports.pendingId();
        if (!id || !active || showing) return;
        if (!ports.canShow()) { retry(); return; }
        showing = true;
        ports.show(() => { void onReload(); }, () => { showing = false; ports.dismiss(id); });
    };
    return {
        check,
        dispose(): void {
            active = false;
            if (timer !== null) ports.clearTimer(timer);
            timer = null;
        },
    };
}
