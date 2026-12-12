// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §3、§4；伺服器 API 端點與命令封包規格書 (doc_spec_1614) §5.3；PROG-2-11861
/**
 * ServerProtocol — 客戶端與 Cloudflare 伺服器共用的命令批次型別（零依賴，不 import cc）。
 *
 * 本檔目前只放命令紀錄與批次上傳的型別（PROG-2-11861 需要 `CommandRecord.ruleVer`）；
 * 帳號、種子、金流等其餘 SRV-06 第 5 章型別與 `tier`／`tierOf`、E7xx 由 PROG-2-11663 補齊。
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
