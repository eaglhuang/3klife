// @spec-source → 伺服器 API 端點與命令封包規格書 (doc_spec_1614) §4 命令分級；伺服器程式模組拆分與開發任務規格書 (doc_spec_1617) §3；PROG-2-11663
/**
 * CommandTier — 依命令名稱與參數判斷命令級別（零依賴，不 import cc；客戶端與 Worker 共用）。
 *
 * 客戶端的 HybridApiClient 用它決定走 /cmd（A）、本機＋outbox（B）或只在本機（C）；
 * 伺服器也用它拒絕走錯端點的請求（例：把 gems 扣款塞進 /commands 批次）。
 *
 * Unity 對照：像一個純 C# 的 `CommandRouter.Classify(name, args)`，客戶端與伺服器引用同一份 dll。
 */
import { API_COMMANDS, type ApiCommandName, type CommandTier } from './ApiCommands';

export type { CommandTier };

/** 付費貨幣（真錢買的）；相關命令一律 A 級（doc_spec_1614 §4） */
export const PAID_CURRENCIES: readonly string[] = Object.freeze(['gems']);

/**
 * 查配表用的回呼。由呼叫端（HybridApiClient、Worker）從目前配表提供；查不到回 undefined。
 * 本檔不直接讀配表，才能保持零依賴。
 */
export interface TierContext {
    /** 獎池抽取時收的貨幣（RewardPoolDef.currency） */
    poolCurrencies?(poolId: string): readonly string[] | undefined;
    /** 商店貨架標價的貨幣 */
    listingCurrency?(shopId: string, listingId: string): string | undefined;
}

function isPaidCurrency(value: unknown): boolean {
    return typeof value === 'string' && PAID_CURRENCIES.includes(value);
}

function text(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function argsRecord(args: unknown): Record<string, unknown> {
    return args && typeof args === 'object' && !Array.isArray(args) ? args as Record<string, unknown> : {};
}

/** 命令表上登錄的級別（不看參數）；未登錄的命令回 undefined（呼叫端應回 E105） */
export function baseTierOf(name: string): CommandTier | undefined {
    if (!Object.prototype.hasOwnProperty.call(API_COMMANDS, name)) return undefined;
    return API_COMMANDS[name as ApiCommandName].tier;
}

/**
 * 實際級別：
 * - wallet.*：幣別是付費貨幣升為 A，其他維持 B。
 * - reward.roll：查得到獎池且不收付費貨幣才降為 B；查不到維持 A（寧可要求連線，不讓正式轉蛋在本機抽）。
 * - shop.buy、shop.quote：查得到貨架且標價不是付費貨幣才降為 B；查不到維持 A。
 * - 其餘照命令表。
 */
export function tierOf(name: string, args: unknown, ctx: TierContext = {}): CommandTier | undefined {
    const base = baseTierOf(name);
    if (base === undefined) return undefined;
    const a = argsRecord(args);
    if (name.indexOf('wallet.') === 0) return isPaidCurrency(a.currency) ? 'A' : base;
    if (name === 'reward.roll') {
        const poolId = text(a.poolId);
        const currencies = poolId && ctx.poolCurrencies ? ctx.poolCurrencies(poolId) : undefined;
        if (!currencies) return base;
        return currencies.some(isPaidCurrency) ? 'A' : 'B';
    }
    if (name === 'shop.buy' || name === 'shop.quote') {
        const shopId = text(a.shopId);
        const listingId = text(a.listingId);
        const currency = shopId && listingId && ctx.listingCurrency ? ctx.listingCurrency(shopId, listingId) : undefined;
        if (currency === undefined) return base;
        return isPaidCurrency(currency) ? 'A' : 'B';
    }
    return base;
}

/** B 級命令才寫進 outbox、批次上傳重演（doc_spec_1617 §3） */
export function isOutboxTier(tier: CommandTier | undefined): boolean {
    return tier === 'B';
}
