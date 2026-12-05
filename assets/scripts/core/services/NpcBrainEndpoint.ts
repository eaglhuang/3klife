// @spec-source → 武將台詞系統（PROG-2-10771）
/**
 * 中台（NPC brain）位址解析（純邏輯，不依賴 cc）。
 *
 * 規則：只有在下列情況才回傳位址，否則回空字串＝不發任何網路請求，由呼叫端走本地台詞後備：
 * 1. 全域 NPC_BRAIN_URL 有明確設定；
 * 2. 網址參數 ?npcBrain= 有明確設定；
 * 3. 頁面主機是本機開發主機（localhost／127.0.0.1／[::1]）→ 預設 http://127.0.0.1:8765。
 * 公開託管的試玩版（例如 github.io）沒有中台，玩家電腦上也不會有該服務。
 */
export const NPC_BRAIN_LOCAL_DEV_URL = 'http://127.0.0.1:8765';

const LOCAL_DEV_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export interface NpcBrainEndpointEnv {
    hostname?: string | null;
    search?: string | null;
    configuredUrl?: unknown;
}

function trimUrl(value: string): string {
    return value.trim().replace(/\/+$/, '');
}

export function resolveNpcBrainBaseUrl(env: NpcBrainEndpointEnv): string {
    if (typeof env.configuredUrl === 'string' && env.configuredUrl.trim()) {
        return trimUrl(env.configuredUrl);
    }
    const match = /[?&]npcBrain=([^&#]+)/.exec(env.search ?? '');
    if (match) {
        try {
            const fromQuery = trimUrl(decodeURIComponent(match[1]));
            if (fromQuery) return fromQuery;
        } catch { /* 參數編碼壞掉就當作未設定 */ }
    }
    if (env.hostname && LOCAL_DEV_HOSTNAMES.has(env.hostname.toLowerCase())) {
        return NPC_BRAIN_LOCAL_DEV_URL;
    }
    return '';
}

/** 讀取目前執行環境（瀏覽器 location／全域設定）；取不到時視為未設定。 */
export function readNpcBrainEnv(): NpcBrainEndpointEnv {
    try {
        const g = globalThis as { NPC_BRAIN_URL?: unknown; location?: { hostname?: string; search?: string } };
        return {
            hostname: g.location?.hostname ?? null,
            search: g.location?.search ?? null,
            configuredUrl: g.NPC_BRAIN_URL,
        };
    } catch {
        return {};
    }
}
