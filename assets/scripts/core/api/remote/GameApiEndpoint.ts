// @spec-source → 伺服器API端點與命令封包規格書 (doc_spec_1614)；PROG-2-12501
/**
 * 遊戲伺服器位址解析（純邏輯，不依賴 cc），規則比照中台位址（NpcBrainEndpoint）：
 * 1. 全域 GAME_API_URL 有明確設定就用（程式或部署端設定，外部連結無法改寫）；
 * 2. 頁面主機是本機開發主機（localhost／127.0.0.1／[::1]）→ 預設本機伺服器 http://127.0.0.1:8787（server-cf `npm run dev`）；
 * 3. 其他情況回空字串＝單機模式，不發任何請求。
 * 網址參數不參與位址解析，外部連結不能把玩家的命令與權杖改送到任意主機。
 *
 * Unity 對照：像 NetworkManager.networkAddress，編輯器預設 localhost，正式版由建置設定寫死。
 */
export const GAME_API_LOCAL_DEV_URL = 'http://127.0.0.1:8787';

const LOCAL_DEV_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export interface GameApiEndpointEnv {
    hostname?: string | null;
    configuredUrl?: unknown;
}

export function resolveGameApiBaseUrl(env: GameApiEndpointEnv): string {
    if (typeof env.configuredUrl === 'string' && env.configuredUrl.trim()) {
        return env.configuredUrl.trim().replace(/\/+$/, '');
    }
    if (env.hostname && LOCAL_DEV_HOSTNAMES.has(env.hostname.toLowerCase())) {
        return GAME_API_LOCAL_DEV_URL;
    }
    return '';
}

/** 讀目前執行環境（瀏覽器 location／全域設定）；取不到視為未設定 */
export function readGameApiEnv(): GameApiEndpointEnv {
    try {
        const g = globalThis as { GAME_API_URL?: unknown; location?: { hostname?: string } };
        return { hostname: g.location?.hostname ?? null, configuredUrl: g.GAME_API_URL };
    } catch {
        return {};
    }
}
