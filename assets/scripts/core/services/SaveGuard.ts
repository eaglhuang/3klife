/**
 * SaveGuard — 永久儲存申請、切背景落盤的排程（不依賴 cc）。只在 saveGuard 開關打開時接線。
 */
export type PersistResult = 'granted' | 'denied' | 'unsupported';

export const SAVE_GUARD_PERSIST_KEY = '3klife.saveGuard.persist';
export const SAVE_GUARD_WARNED_KEY = '3klife.saveGuard.warned';

interface PersistStorage { persist?: () => Promise<boolean> }
export interface GuardKeyValue { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** 申請永久儲存並記住結果；不支援或出錯都不丟錯 */
export async function requestPersistentStorage(storage: PersistStorage | null | undefined, memo?: GuardKeyValue | null): Promise<PersistResult> {
    let result: PersistResult = 'unsupported';
    try {
        if (typeof storage?.persist === 'function') result = (await storage.persist()) ? 'granted' : 'denied';
    } catch {
        result = 'unsupported';
    }
    try { memo?.setItem(SAVE_GUARD_PERSIST_KEY, result); } catch { /* 記不住不影響遊玩 */ }
    return result;
}

/** 沒核准時只提醒一次：回 true 表示這次要提醒（同時記下已提醒） */
export function claimEvictionWarning(result: PersistResult, memo: GuardKeyValue | null | undefined): boolean {
    if (result === 'granted' || !memo) return false;
    try {
        if (memo.getItem(SAVE_GUARD_WARNED_KEY)) return false;
        memo.setItem(SAVE_GUARD_WARNED_KEY, '1');
        return true;
    } catch {
        return false;
    }
}

/** 記憶體即將被別的存檔取代（重新開始、還原、匯入、重新載入）：不可再把舊記憶體寫回去 */
let suspended = false;
export function suspendBackgroundSave(): void { suspended = true; }
export function resumeBackgroundSave(): void { suspended = false; }
export function backgroundSaveSuspended(): boolean { return suspended; }

/**
 * 切背景落盤：可寫才寫；寫的途中又觸發（連續切背景、兩種事件一起來）只補寫一次。
 * save 要在呼叫當下就取快照（GameSession.save 即是），失敗只記警告。
 */
export function createBackgroundSaver(canSave: () => boolean, save: () => Promise<unknown>): () => Promise<void> {
    let running: Promise<void> | null = null;
    let again = false;
    const run = async (): Promise<void> => {
        do {
            again = false;
            if (suspended || !canSave()) return;
            try { await save(); } catch (error) { console.warn('[SaveGuard] 切背景存檔失敗', error); }
        } while (again);
    };
    return () => {
        if (running) { again = true; return running; }
        running = run().then(() => { running = null; });
        return running;
    };
}
