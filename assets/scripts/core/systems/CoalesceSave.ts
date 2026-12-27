/** 同一個同步動作裡的多次「要求存檔」併成一次，且延到動作做完才寫：扣款和效果一定落在同一筆。 */
export function coalesceSave(save: () => void): () => void {
    let queued = false;
    return () => {
        if (queued) return;
        queued = true;
        void Promise.resolve().then(() => { queued = false; save(); });
    };
}
