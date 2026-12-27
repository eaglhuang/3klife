/** 扣款和效果中間有等待或中途存檔時，整段壓住存檔，做完只寫一次（中途關掉就整段沒發生）。 */
export interface SaveHoldHost { holdActionSaves?(): () => Promise<void> }

export async function withSavesHeld<T>(host: object, run: () => T | Promise<T>): Promise<T> {
    const release = (host as SaveHoldHost).holdActionSaves?.();
    try {
        return await run();
    } finally {
        await release?.();
    }
}
