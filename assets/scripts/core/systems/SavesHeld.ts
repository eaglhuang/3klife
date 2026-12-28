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

/**
 * 領獎命令（reward.claim／reward.roll）執行期間壓住存檔：銀兩道具入帳和「已領」紀錄落在同一筆。
 * 在呼叫端包（不改 localserver 規則檔）。同時有多筆時，最後一筆做完才放行。
 */
export function holdSavesOnRewardCommands(
    api: { cmd<T = unknown>(name: string, args: unknown, opts?: any): Promise<T | any> },
    host: () => SaveHoldHost,
): void {
    const cmd = api.cmd.bind(api);
    let running = 0;
    let release: (() => Promise<void>) | undefined;
    api.cmd = (async (name: string, args: unknown, opts?: any) => {
        if (name !== 'reward.claim' && name !== 'reward.roll') return cmd(name, args, opts);
        if (running++ === 0) release = host().holdActionSaves?.();
        try {
            return await cmd(name, args, opts);
        } finally {
            if (--running === 0) {
                const done = release;
                release = undefined;
                await done?.();
            }
        }
    }) as typeof api.cmd;
}
