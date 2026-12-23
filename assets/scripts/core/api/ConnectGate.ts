// @spec-source → 離線遊玩同步網路防弊規格書（PR #5350）第 19 章第 1、3 點；PROG-2-12704
/**
 * ConnectGate — 客戶端判斷「這個系統現在要不要連線」的唯一入口。各系統不得自己判斷。
 *
 * 許可只放記憶體（使用者 2026-12-23 定，不寫存檔）；重開遊戲又沒網路時回到預設「可離線」。
 * 每次同步（ServerLink）由伺服器更新；版本號只能變大。Unity 對照：一個全域 service locator 取得的單例。
 */
import {
    DEFAULT_CONNECT_PERMIT, acceptConnectPermit, connectModeFor, normalizeConnectPermit, type ConnectPermit,
} from '../../shared/net/ConnectPermit';

export class ConnectGate {
    private _permit: ConnectPermit = DEFAULT_CONNECT_PERMIT;
    private _version = '';
    private _playerId = '';

    public get permit(): ConnectPermit {
        return this._permit;
    }

    /** 遊戲版本與玩家代號（登入後設定）；沒設時版本與玩家範圍的規則不會命中 */
    public setContext(ctx: { version?: string; playerId?: string }): void {
        if (ctx.version !== undefined) this._version = ctx.version;
        if (ctx.playerId !== undefined) this._playerId = ctx.playerId;
    }

    /** 收下伺服器下發的許可；格式不對或版本沒變大回 false（維持原許可） */
    public update(raw: unknown): boolean {
        const next = normalizeConnectPermit(raw);
        if (!next) return false;
        const chosen = acceptConnectPermit(this._permit, next);
        if (chosen === this._permit) return false;
        this._permit = chosen;
        return true;
    }

    /** 這個系統現在要不要連線才能玩 */
    public requiresConnection(system: string): boolean {
        return connectModeFor(this._permit, { system, version: this._version, playerId: this._playerId }) === 'online-only';
    }
}

/** 全遊戲共用的一個入口 */
export const connectGate = new ConnectGate();
