// @spec-source → PROG-2-9153 網頁版建置編號（stamp-web-build.js）；1226-f
/**
 * BuildUpdateCheck — 遊戲開著時發現網站已換新版，請玩家重新整理。不依賴 cc，不寫任何存檔。
 * 只在蓋過章的網頁版啟用：開發版／預覽／原生沒有建置編號，什麼都不做。
 */
export const BUILD_ID_GLOBAL = '__3KLIFE_BUILD_ID__';

export interface BuildUpdateEnv {
    currentId(): string | null;
    fetchLatestId(): Promise<string | null>;
}

export const webBuildUpdateEnv: BuildUpdateEnv = {
    currentId: () => {
        const id = (globalThis as unknown as Record<string, unknown>)[BUILD_ID_GLOBAL];
        return typeof id === 'string' && id ? id : null;
    },
    fetchLatestId: async () => {
        // 網址每次不同，不吃 GitHub Pages 的 10 分鐘快取
        const res = await fetch(`version.json?_=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const id = ((await res.json()) as { id?: unknown } | null)?.id;
        return typeof id === 'string' && id ? id : null;
    },
};

export class BuildUpdateCheck {
    private _dismissed: string | null = null;
    private _asking: Promise<string | null> | null = null;

    public constructor(private readonly _env: BuildUpdateEnv = webBuildUpdateEnv) {}

    /** 有還沒被玩家關掉的新版就回它的編號；抓不到、同版、開發版回 null */
    public async pendingId(): Promise<string | null> {
        const current = this._env.currentId();
        if (!current) return null;
        if (!this._asking) {
            this._asking = this._env.fetchLatestId().catch(() => null).then((id) => {
                this._asking = null;
                return id;
            });
        }
        const latest = await this._asking;
        return latest && latest !== current && latest !== this._dismissed ? latest : null;
    }

    /** 玩家按了「稍後」：同一個新版不再提示 */
    public dismiss(id: string): void {
        this._dismissed = id;
    }
}

/** 整個執行期間共用一份，離開再進大廳不重複提示 */
export const buildUpdateCheck = new BuildUpdateCheck();
