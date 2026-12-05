// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.1 存檔也是 API、§5.7；PROG-2-9201
/**
 * ApiSaveGateway — GameSession 看到的「存檔服務」，背後一律走本機 adapter 的 save.* 命令。
 *
 * GameSession 只需要 save／load／lastLoadRecoveredFromBackup 三件事（見 SessionSaveService），
 * 所以舊的 PlayerSaveService 與本 gateway 都符合同一個形狀；舊測試照常傳 PlayerSaveService。
 * 寫檔由本機 adapter 原子完成並遞增 saveRev，GameSession 不直接碰存檔後端。
 */
import type { SaveLoadResult } from '../../../shared/api/ApiCommands';
import { ApiError } from '../../../shared/api/ApiErrors';
import type { PlayerSaveSnapshot } from '../../services/PlayerSaveService';
import type { LocalApiAdapter } from './LocalApiAdapter';

export interface SessionSaveService {
    save(snapshot: PlayerSaveSnapshot): Promise<void>;
    load(): Promise<PlayerSaveSnapshot | null>;
    lastLoadRecoveredFromBackup(): boolean;
}

export class ApiSaveGateway implements SessionSaveService {
    private _recovered = false;

    /** 以本機 adapter 為後端；寫入直接走 save.full 處理器，不排本機 API 佇列（見 save()） */
    public constructor(private readonly _api: LocalApiAdapter) {}

    public lastLoadRecoveredFromBackup(): boolean {
        return this._recovered;
    }

    /**
     * 寫入直接呼叫 save.full 處理器，不排本機 API 佇列（PROG-2-10716）。
     * 原因：GameSession 的寫入序列在等待存檔時，若還要排進 API 佇列，會和學府 save.write（持有佇列、等 GameSession 寫入）互等成死結。
     * GameSession 自己已序列化所有存檔，快照在輪到時才取，順序仍正確。
     */
    public async save(snapshot: PlayerSaveSnapshot): Promise<void> {
        try {
            await this._api.invokeAsCommand('save.full', { snapshot });
        } catch (error) {
            const code = error instanceof ApiError ? error.def.code : 'E199';
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`[ApiSaveGateway] 存檔失敗 ${code}：${message}`);
        }
    }

    public async load(): Promise<PlayerSaveSnapshot | null> {
        const res = await this._api.query<SaveLoadResult>('save.load');
        if (!res.ok) throw new Error(`[ApiSaveGateway] 讀檔失敗 ${res.errorCode} ${res.reason}：${res.message}`);
        this._recovered = res.result.recoveredFromBackup;
        return res.result.snapshot as PlayerSaveSnapshot | null;
    }
}
