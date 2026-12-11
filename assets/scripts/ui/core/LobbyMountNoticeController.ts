// @spec-source → 新手前 20 分鐘走查 newbie-20min.md P5；PROG-2-11188、PROG-2-11238
/**
 * LobbyMountNoticeController — 大廳面板點不開時，說白話原因（純邏輯，不依賴 cc）。
 *
 * 原本面板沒掛好一律顯示「此功能尚未開放」，玩家分不出是「還在準備」還是「壞了」。
 * 這裡記住掛載進度與失敗的面板，點不開時回傳該顯示的 i18n 鍵：
 *   - 還在掛載中 → loading（請稍候）
 *   - 掛載結束且有面板失敗 → failed（重新進入大廳再試）
 *   - 其餘 → notOpen（功能真的還沒開放，維持原文案）
 */
export type LobbyMountNoticeKind = 'loading' | 'failed' | 'notOpen';

export const LOBBY_MOUNT_NOTICE_KEYS: Readonly<Record<LobbyMountNoticeKind, string>> = {
    loading: 'ui.lobby.mount.loading',
    failed: 'ui.lobby.mount.failed',
    notOpen: 'ui.lobby.mount.notOpen',
};

export class LobbyMountNoticeController {
    private _mounting = false;
    private readonly _failed = new Set<string>();

    /** 開始掛載整串面板（重新進大廳會重置失敗紀錄） */
    public begin(): void {
        this._mounting = true;
        this._failed.clear();
    }

    public markFailed(mountId: string): void {
        this._failed.add(mountId);
    }

    /** 整串掛載結束（成功或部分失敗都算結束） */
    public finish(): void {
        this._mounting = false;
    }

    public get failedIds(): readonly string[] {
        return Array.from(this._failed);
    }

    public kind(): LobbyMountNoticeKind {
        if (this._mounting) return 'loading';
        return this._failed.size > 0 ? 'failed' : 'notOpen';
    }

    /** 取要顯示的字；t 查不到鍵（回傳鍵本身或空字串）時用 fallback */
    public message(t: (key: string) => string, fallbackNotOpen: string): string {
        const kind = this.kind();
        const key = LOBBY_MOUNT_NOTICE_KEYS[kind];
        const text = t(key);
        return text && text !== key ? text : fallbackNotOpen;
    }
}
