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
    /** batchId：推導本機種子用的那一批（PROG-2-12480）；伺服器有帶就用該批檢查，沒帶用最新一批 */
    | { kind: 'local'; seed: number; batchId?: string };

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
    /**
     * outbox 合併壓縮後才有（doc_spec_1609 §2）：本筆代表 fromSeq～seq 共 count 筆同類命令，
     * 冪等鍵範圍是 firstIdemKey～idemKey。只會合併沒有亂數、可交換順序的命令。
     */
    merged?: { fromSeq: number; firstIdemKey: string; count: number };
    /**
     * 只在上傳封包裡，不寫進存檔：客戶端佇列裡排在本筆前面那一筆的 seq（第一筆＝ackedSeq）。
     * 伺服器用它分辨「序號本來就有缺」與「這批少送了一筆」。
     */
    prevSeq?: number;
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
    /** Web 新訪客的 Cloudflare Turnstile token（伺服器開啟 TURNSTILE_ENABLED 時必填；android／ios 不用）。PROG-2-12345 */
    turnstileToken?: string;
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
/** 省略 count 時的批次大小（Q-SRV-12） */
export const DEFAULT_SEED_BATCH_COUNT = 50;

/**
 * purpose：批次綁定的用途（SRV-01 第 6.1 節第 2 條），格式 `^[a-z][a-z0-9_.-]{0,31}$`。
 * 同用途還有沒用完的批次時，伺服器回同一批（不另發），避免反覆領種子挑結果（PROG-2-12472）。
 */
export interface SeedBatchRequest { v: number; reqId: string; purpose: string; count?: number; }
/** usedUpto：伺服器已確認用到的 index（-1＝還沒用） */
export interface SeedBatchResponse { batchId: string; purpose: string; seeds: number[]; usedUpto: number; issuedAt: number; serverTime: number; }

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

export interface RankBeginRequest {
    v: number;
    reqId: string;
    /** 第一批只有 'kills'（doc_spec_1611 Q-SRV-32） */
    board: string;
    configVer: string;
    /** 雙方陣容（core/systems/RankReplay 的 RankRoster）；伺服器自算 rosterHash 並綁在戰票上，重演用同一份 */
    roster: unknown;
}
export interface RankBeginResponse {
    battleId: string;
    /** 一次性種子（64 位十六進位，DeterministicRng 格式） */
    seed: string;
    configVer: string;
    ruleVer: number;
    rosterHash: string;
    expiresAt: number;
}
export interface RankSubmitRequest {
    v: number;
    reqId: string;
    idemKey: string;
    battleId: string;
    /** 排行戰輸入紀錄（shared/battle/BattleInputLog.ts） */
    inputLog: unknown;
    localResultHash: string;
    /** 本機算出的分數；超過依陣容推算的上限回 E752 */
    localScore: number;
}
/** ok:true；errorCode E754＝審核中、E750＝與伺服器重演不一致（status rejected，以伺服器 score／outcomeHash 為準） */
export interface RankSubmitResponse { score: number; status: 'review' | 'public' | 'rejected'; outcomeHash: string; rank?: number; }
export interface RankBoardEntry { rank: number; score: number; /** 玩家 id 雜湊前 12 碼，不回 id 原文 */ playerTag: string; }
export interface RankBoardResponse { seasonId: string; board: string; entries: RankBoardEntry[]; }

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

// ── 錢包與存檔（SRV-06 §3、SRV-01 §5.1、SRV-07 §6；PROG-2-11668） ──

/**
 * 快照裡屬於 A 級（伺服器權威）的欄位，JSON Pointer 寫法。
 * `save.full` 與補丁出現任何一個都回 `E103`（SRV-02 第 2 章、SRV-07 第 6 章）；
 * 客戶端上傳前用 `stripAuthorityFields` 拿掉，下載後用伺服器回的 `authority` 覆蓋。
 */
export const A_TIER_SNAPSHOT_PATHS: readonly string[] = Object.freeze([
    '/gachaWallet/gems',
]);

function pointerSegments(pointer: string): string[] {
    return pointer.split('/').slice(1).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
}

function hasOwn(obj: unknown, key: string): boolean {
    return !!obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
}

/** 快照有 A 級欄位就回它的路徑（第一個找到的），沒有回 undefined */
export function findAuthorityField(snapshot: unknown): string | undefined {
    for (const pointer of A_TIER_SNAPSHOT_PATHS) {
        let node: unknown = snapshot;
        let found = true;
        for (const seg of pointerSegments(pointer)) {
            if (!hasOwn(node, seg)) { found = false; break; }
            node = (node as Record<string, unknown>)[seg];
        }
        if (found) return pointer;
    }
    return undefined;
}

/** 回一份拿掉 A 級欄位的淺層複本（只複製路徑上的物件，不改原物件） */
export function stripAuthorityFields<T>(snapshot: T): T {
    if (!snapshot || typeof snapshot !== 'object') return snapshot;
    const root = { ...(snapshot as Record<string, unknown>) };
    for (const pointer of A_TIER_SNAPSHOT_PATHS) {
        const segs = pointerSegments(pointer);
        let parent: Record<string, unknown> = root;
        let ok = true;
        for (let i = 0; i < segs.length - 1; i++) {
            const child = parent[segs[i]];
            if (!child || typeof child !== 'object' || Array.isArray(child)) { ok = false; break; }
            const copy = { ...(child as Record<string, unknown>) };
            parent[segs[i]] = copy;
            parent = copy;
        }
        if (ok) delete parent[segs[segs.length - 1]];
    }
    return root as T;
}

/** 伺服器權威的 A 級狀態；`save.pull` 與 A 級命令回應帶它，客戶端直接覆蓋不合併（SRV-01 §5.1） */
export interface AuthorityState {
    /** 目前只有付費貨幣 gems；保底、限購由後續卡加 */
    wallet: Record<string, number>;
}

/** POST /api/v1/save/pull 的 result */
export interface SavePullResponse {
    /** 只含 B 級欄位；null 代表伺服器還沒有存檔 */
    snapshot: unknown | null;
    anchorHash: string | null;
    saveRev: number;
    aRev: number;
    authority: AuthorityState;
    /** 伺服器有沒有 B 級分片（SRV-14 第 5.1 節）：missing＝還沒搬家，請客戶端送一次 save.full */
    bstate: 'missing' | 'ready';
}

/** POST /api/v1/save/full 的 result */
export interface SaveFullResponse {
    hash: string;
    saveRev: number;
    /** B 級分片處理結果（SRV-14 第 5.1、5.3 節） */
    bstate: SaveFullBStateResult;
}

export interface SaveFullBStateResult {
    /** true＝第一次搬家；false＝檢查點 */
    migrated: boolean;
    /** 這次寫入的分片數 */
    stored: number;
    /** 超過大小上限被拒收的分片（E714） */
    rejected: string[];
    /** owned 分片與伺服器不一致、伺服器不採用的分片（E712） */
    diverged: string[];
    /** 本次檢查點對應的 ackSeq（bstate_base_seq） */
    baseSeq: number;
}

/** PlayerAuthority.grant 的輸入（訂單或收據發貨；SRV-02 §6.1 兩段式發貨的 DO 端） */
export interface GrantOrder {
    source: 'ecpay' | 'google' | 'apple' | 'admin';
    /** order＝綠界訂單、receipt＝商店收據；同一個 refKind＋refId 只入帳一次 */
    refKind: 'order' | 'receipt';
    refId: string;
    productId: string;
    /** 例：{ gems: 300 } */
    grant: Record<string, number>;
}

export interface GrantResult {
    /** false＝之前已入帳（冪等命中） */
    granted: boolean;
    aRev: number;
    balance: Record<string, number>;
}

/** 扣回（退款、Voided Purchases；SRV-02 第 6.1 節第 6 步） */
export interface ReclaimResult {
    /** false＝之前已扣回，或這張收據從沒入帳 */
    reclaimed: boolean;
    aRev: number;
    balance: Record<string, number>;
    /** 付費貨幣為負：付費功能鎖定（E726） */
    locked: boolean;
}
