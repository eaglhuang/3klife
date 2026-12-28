/**
 * OutingTabLock — 「出巡進行中」的跨分頁鎖（Web Locks）。
 *
 * 出巡快照放在本機儲存，第二個分頁開大廳會把它當成「上次強制關遊戲」結算掉（獎勵 ×0.7、盲盒沒了），
 * 而第一個分頁其實還在玩。出巡中的分頁持有這把鎖；別的分頁看到鎖就不讀檔、不存檔，只提示。
 * 分頁關閉或重新整理時瀏覽器自動放鎖，原本的「強制關閉後自動撤退結算」不受影響。
 * 沒有 Web Locks 的環境（舊瀏覽器、原生包）照舊行為。
 */
export const OUTING_TAB_LOCK = '3klife.outing';

export interface TabLockManager {
    request(name: string, callback: () => Promise<void>): Promise<unknown>;
    query(): Promise<{ held?: readonly { name?: string }[] }>;
}

function browserLocks(): TabLockManager | null {
    return (globalThis as { navigator?: { locks?: TabLockManager } }).navigator?.locks ?? null;
}

export class OutingTabGuard {
    private _release: (() => void) | null = null;
    /** 本分頁被別頁的出巡擋下（畫面用；重新整理才解除） */
    public blocked = false;

    public constructor(private readonly _locks: () => TabLockManager | null = browserLocks) {}

    /** 本分頁開始持有（重複呼叫沒事） */
    public hold(): void {
        const locks = this._locks();
        if (!locks || this._release) return;
        const gate = new Promise<void>((resolve) => { this._release = resolve; });
        void Promise.resolve(locks.request(OUTING_TAB_LOCK, () => gate)).catch(() => undefined);
    }

    public release(): void {
        this._release?.();
        this._release = null;
    }

    /** 別的分頁是否正在出巡；查不到一律當沒有 */
    public async heldElsewhere(): Promise<boolean> {
        const locks = this._locks();
        if (!locks || this._release) return false;
        try {
            const state = await locks.query();
            return (state.held ?? []).some((lock) => lock.name === OUTING_TAB_LOCK);
        } catch {
            return false;
        }
    }
}

export const outingTabGuard = new OutingTabGuard();
