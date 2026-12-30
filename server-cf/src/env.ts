/**
 * Worker 的綁定與設定（doc_spec_1616 SRV-08 第 3 章）。
 * 祕密（JWT_SIGNING_KEY 等）由 `wrangler secret put` 設定，程式碼與設定檔都不放值。
 */
import type { PlayerAuthority } from './do/PlayerAuthority';

export interface Env {
    PLAYER_AUTHORITY: DurableObjectNamespace<PlayerAuthority>;
    DB: D1Database;
    HOT: KVNamespace;
    CONTENT: R2Bucket;
    RL_PAY: RateLimit;
    RL_LLM: RateLimit;
    RL_AUTH: RateLimit;
    ENV: string;
    /** 允許跨來源的網頁來源（逗號分隔、逐字比對）；空白＝不放行（PROG-2-12501）。ENV=development 另外放行本機開發主機 */
    CORS_ORIGINS?: string;
    NPC_BRAIN_URL: string;
    /** Worker 呼叫 NPC Brain 的權杖（secret，`wrangler secret put NPC_BRAIN_TOKEN`）；空白＝不生成新台詞 */
    NPC_BRAIN_TOKEN?: string;
    /** 逗號分隔的 Google OAuth 用戶端 id；空白＝不開放 Google 綁定 */
    GOOGLE_CLIENT_IDS?: string;
    /** HS256 金鑰（secret）；`kv` 版本 1 */
    JWT_SIGNING_KEY?: string;
    /** 換金鑰期間的上一把（secret）；`kv` 版本 0 */
    JWT_SIGNING_KEY_PREV?: string;
    /** 營運手動降級（normal／degraded／exhausted）；優先序低於 KV `cfg:quota-mode` */
    QUOTA_MODE?: string;
    /** Google Play 套件名稱；空白＝尚未開放 Google Play 購買 */
    GOOGLE_PLAY_PACKAGE?: string;
    /** Play Console 服務帳戶 JSON（secret，`wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON`） */
    GOOGLE_SERVICE_ACCOUNT_JSON?: string;
    /** 內容包 CDN 位址（https，R2 公開網域）；空白＝內容下行尚未開放（PROG-2-11670） */
    CONTENT_CDN_BASE?: string;
    /** Web 訪客建立帳號時驗 Cloudflare Turnstile（true／1／on 才開）；未設＝關閉（PROG-2-12345，Q-SRV-101） */
    TURNSTILE_ENABLED?: string;
    /** Turnstile widget 的 secret key（secret，`wrangler secret put TURNSTILE_SECRET_KEY`）；開關打開卻沒設時，新 Web 帳號回 E104 */
    TURNSTILE_SECRET_KEY?: string;
    /** 嚴重錯誤紀錄的獨立 D1（PROG-2-12725）；跟玩家資料庫 DB 分開。沒綁定＝收件口只回 202 不寫 */
    CRASH_DB?: D1Database;
    /** 錯誤收件口總開關：on／true／1 才收；預設關 */
    CRASH_INGEST?: string;
    /** 錯誤統計查詢的營運權杖（secret，`wrangler secret put OPS_TOKEN`）；沒設＝查詢一律 401 */
    OPS_TOKEN?: string;
}
