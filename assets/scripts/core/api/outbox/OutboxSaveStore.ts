// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §2；PROG-2-11662
/**
 * OutboxSaveStore — 把 CommandOutbox 跟本機存檔放在同一次寫入（doc_spec_1609 §2 第 1 點）。
 *
 * 包住原本的 LocalSaveStore（單機＝PlayerSaveService）：存檔時把 outbox 放進快照的 `commandOutbox` 欄位，
 * 由 PlayerSaveService 一次寫進同一個鍵（Web＝IndexedDB、原生＝本機存檔）；讀檔時取出還原、再把欄位拿掉，
 * 玩法程式看到的快照跟以前一樣。狀態變更與命令紀錄要嘛一起落地，要嘛一起沒落地。
 *
 * Unity 對照：像 Decorator 包住 ISaveService，在 Serialize 前把日誌塞進同一份 JSON。
 */
import type { PlayerSaveSnapshot } from '../../services/PlayerSaveService';
import type { LocalSaveStore } from '../localserver/SaveCommands';
import type { CommandOutbox } from './CommandOutbox';

export const OUTBOX_SAVE_FIELD = 'commandOutbox';

export class OutboxSaveStore implements LocalSaveStore {
    public constructor(
        private readonly _inner: LocalSaveStore,
        private readonly _outbox: CommandOutbox,
        /** 讀檔還原後通知（例：讓 LocalApiAdapter 的紀錄序號接著 outbox 往下編） */
        private readonly _onRestored?: (lastSeq: number) => void,
    ) {}

    public async save(snapshot: PlayerSaveSnapshot, saveRev?: number): Promise<void> {
        const withOutbox = { ...snapshot, [OUTBOX_SAVE_FIELD]: this._outbox.serialize() } as PlayerSaveSnapshot;
        await this._inner.save(withOutbox, saveRev);
    }

    public async load(): Promise<PlayerSaveSnapshot | null> {
        const snapshot = await this._inner.load();
        if (!snapshot) return null;
        const { [OUTBOX_SAVE_FIELD]: raw, ...rest } = snapshot as PlayerSaveSnapshot & Record<string, unknown>;
        if (raw !== undefined) {
            this._outbox.restore(raw);
            this._onRestored?.(this._outbox.lastSeq);
        }
        return rest as PlayerSaveSnapshot;
    }

    public loadRev(): Promise<number> {
        return this._inner.loadRev();
    }

    public lastLoadRecoveredFromBackup(): boolean {
        return this._inner.lastLoadRecoveredFromBackup();
    }
}
