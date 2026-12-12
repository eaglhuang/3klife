// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §3、§4；伺服器 API 端點與命令封包規格書 (doc_spec_1614) §5；PROG-2-11861、PROG-2-11663
/**
 * ServerProtocol — 客戶端與 Cloudflare 伺服器共用的命令批次型別（零依賴，不 import cc）。
 *
 * 命令紀錄與批次上傳（PROG-2-11861 加 `CommandRecord.ruleVer`），以及 SRV-06 第 5 章其餘請求與回應型別
 * （帳號、種子、內容包、金流、收據、排行戰、台詞；PROG-2-11663）。命令級別與 `tierOf` 在 CommandTier.ts，
 * E7xx 錯誤碼在 ApiErrors.ts。
 *
 * Unity 對照：像一組放在共用 asmdef 的 DTO，客戶端與伺服器同一份定義，序列化格式不會兩邊各寫一套。
 */
import type { ApiDeltaOp } from './ApiProtocol';

/** 種子來源：伺服器預發批次，或預發用完後的本機種子（SRV-01 第 3 章） */
export type SeedRef =
    | { kind: 'issued'; batchId: string; index: number }
    | { kind: 'local'; seed: number };

/** 內容包版本（SRV-06 第 5.3 節） */
export interface ContentVersions {
    config: string;
    dialogue?: string;
    strategy?: string;
    snapshotPool?: string;
}

/** 一筆 B 級命令紀錄（本機執行成功後寫進 outbox，之後批次上傳給伺服器重演） */
export interface CommandRecord {
    /** 本機遞增序號，從上次被伺服器確認的序號 +1 */
    seq: number;
    /** IApiClient 命令名，例：'battle.settle' */
    name: string;
    /** 只含意圖；不得含價格、數量結果、獎勵內容 */
    args: unknown;
    idemKey: string;
    /** 用到亂數時必填 */
    seedRef?: SeedRef;
    /** 執行當下的配表版本（資料） */
    configVer: string;
    /**
     * 執行當下的共用規則版本（程式）＝ `RULE_VER`（RuleVersion.ts）。
     * 伺服器只用同版本的規則重演；不在保留範圍內就不重演，改用每小時上限夾制（doc_spec_1609 §3.1）。
     */
    ruleVer: number;
    /** 用到內容包時必填 */
    contentVer?: { dialogue?: string; strategy?: string; snapshotPool?: string };
    /** 客戶端推算的伺服器時間，只供參考 */
    clientTime: number;
    /** 本機結果摘要，伺服器比對用；不作為真偽依據 */
    localResultHash?: string;
}

/** POST /api/v1/commands 請求（每批最多 200 筆） */
export interface CommandBatchRequest {
    v: number;
    reqId: string;
    baseRev: number;
    fromSeq: number;
    commands: CommandRecord[];
    have: ContentVersions;
}

/** 單筆命令被伺服器調整的紀錄 */
export interface CommandAdjustment {
    seq: number;
    /** 錯誤碼，例：'E702'（上限截斷）、'E707'（規則版本不在保留範圍，改夾制） */
    reason: string;
    clamped?: Record<string, number>;
}

/** POST /api/v1/commands 回應 */
export interface CommandBatchResponse {
    v: number;
    reqId: string;
    ok: boolean;
    saveRev: number;
    ackSeq: number;
    delta: ApiDeltaOp[];
    adjusted: CommandAdjustment[];
    serverTime: number;
    seeds?: { batchId: string; count: number };
    content?: Partial<Record<keyof ContentVersions, { to: string; url: string }>>;
    errorCode?: string;
}

/** 每批上限（Q-SRV-61） */
export const COMMAND_BATCH_MAX = 200;

/** 客戶端平台（X-Platform 標頭） */
export type ServerPlatform = 'web' | 'android' | 'ios';

// ── 帳號（SRV-06 §5.1） ──

/** POST /api/v1/auth/guest */
export interface GuestAuthRequest {
    v: number;
    /** 安裝時產生的隨機 UUID，存本機；不是硬體序號 */
    deviceId: string;
    platform: ServerPlatform;
    clientVersion: string;
}

/** 權杖組；Web 平台的 refreshToken 為空字串，改由 HttpOnly cookie 下發（§5.1.1 第 6 點） */
export interface TokenPair {
    /** 也是 PlayerAuthority 的 DO 名稱 */
    playerId: string;
    /** JWT，有效 15 分鐘（Q-SRV-60） */
    accessToken: string;
    accessExpiresAt: number;
    /** 不透明隨機字串，有效 30 天；每次換發就作廢舊的（輪替） */
    refreshToken: string;
    refreshExpiresAt: number;
    serverTime: number;
}

/** POST /api/v1/auth/refresh；Web 平台的 refreshToken 可省略，由 cookie 帶 */
export interface RefreshRequest {
    v: number;
    refreshToken?: string;
    deviceId: string;
}

/** POST /api/v1/auth/link（需 JWT；§5.1.1）：第一階段只開 google，apple 第二階段，web 另定 */
export interface LinkRequest {
    v: number;
    provider: 'google' | 'apple' | 'web';
    /** 供應商發的身分憑證（Google ID token 等）；伺服器驗完即丟，不存原文 */
    credential: string;
    deviceId: string;
    platform: ServerPlatform;
}

/** JWT payload（HS256，金鑰只在 Worker secret） */
export interface AccessClaims {
    /** playerId */
    sub: string;
    /** deviceId */
    did: string;
    /** 簽發時間（秒） */
    iat: number;
    /** 到期時間（秒） */
    exp: number;
    /** 金鑰版本，換金鑰時用 */
    kv: number;
    /** 是否已綁定帳號（§5.1.1）；未綁定不可呼叫 A 級命令、付費與全球排行 */
    lnk: 0 | 1;
}

// ── 種子批次（SRV-06 §5.4；只發 B 級用的種子） ──

export const SEED_BATCH_MAX = 100;

export interface SeedBatchRequest { v: number; reqId: string; count: number; }
export interface SeedBatchResponse { batchId: string; seeds: number[]; issuedAt: number; serverTime: number; }

// ── 內容包（SRV-06 §5.5） ──

export interface ManifestRequest { v: number; have: ContentVersions; }
export interface ManifestResponse {
    latest: ContentVersions;
    downloads: Array<{ kind: keyof ContentVersions; version: string; url: string; md5: string; bytes: number }>;
    serverTime: number;
}

// ── Web 金流（SRV-06 §5.6；Q-SRV-20 綠界未回覆前 Web 不開付費入口） ──

/** 本體只有商品 id；價格由伺服器價目表取，客戶端送任何金額一律 E103 */
export interface ShopOrderRequest { v: number; reqId: string; idemKey: string; productId: string; }
export interface ShopOrderResponse {
    /** 伺服器產生，綠界 MerchantTradeNo（20 字以內英數） */
    orderNo: string;
    payUrl: string;
    /** 含伺服器算好的 CheckMacValue；客戶端只負責 POST 出去 */
    formFields: Record<string, string>;
    expiresAt: number;
}

// ── Google Play 收據（SRV-06 §5.7） ──

export interface GoogleVerifyRequest {
    v: number;
    reqId: string;
    /** 用 purchaseToken 的雜湊 */
    idemKey: string;
    productId: string;
    purchaseToken: string;
    orderId?: string;
}
export interface IapVerifyResponse { granted: boolean; balance: Record<string, number>; ledgerId: string; }

// ── 排行戰（SRV-06 §5.8；第 3 階段） ──

export interface RankBeginRequest { v: number; reqId: string; board: string; rosterHash: string; }
export interface RankBeginResponse { battleId: string; seed: number; configVer: string; expiresAt: number; }
export interface RankSubmitRequest {
    v: number;
    reqId: string;
    idemKey: string;
    battleId: string;
    /** 排行戰輸入紀錄；型別由 SRV-03 實作卡放 shared/battle/BattleInputLog.ts，定案前先用 unknown */
    inputLog: unknown;
    localResultHash: string;
}
export interface RankSubmitResponse { score: number; status: 'review' | 'public' | 'rejected'; rank?: number; }

// ── 台詞（SRV-06 §5.9） ──

/** 一次最多 20 個鍵（場景預取用） */
export const DIALOGUE_LOOKUP_MAX = 20;

/** 規格書的 DialogueKey；改名避免和 shared/dialogue/DialogueKey.ts 模組名混淆 */
export interface DialogueLookupKey {
    generalId: string;
    scene: string;
    /** 送進 LLM 的每一個變因，由 shared/dialogue/DialogueKey.ts 產生 */
    vars: Record<string, string | number>;
    /** 客戶端算，伺服器重算比對；不一致回 E773 */
    keyHash: string;
}
export interface DialogueLookupRequest { v: number; keys: DialogueLookupKey[]; }
export interface DialogueLookupResponse {
    hits: Array<{ keyHash: string; lines: string[]; ver: string }>;
    /** 已排入生成，ok:true 附 E770 */
    misses: string[];
    quotaLeft: number;
}
