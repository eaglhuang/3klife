// @spec-source → 伺服器 API 端點與命令封包規格書 (doc_spec_1614) §5.1.1、§7；PROG-2-11862
/**
 * AccountLinkPolicy — 帳號綁定門檻與更新權杖存放位置（零依賴，不 import cc；Worker 與客戶端共用）。
 *
 * - 未綁定（訪客）帳號只能玩非 A 級內容：A 級命令、付費入口、全球排行一律回 E795。
 * - 客戶端在玩家點付費入口前先用同一個函式判斷，未綁定就導向綁定頁，不送出會被拒的請求。
 * - 本檔只定門檻，不新增任何付費入口（Web 在綠界定案前不開付費，Q-SRV-20）。
 *
 * Unity 對照：像一個純 C# 的 `EntitlementGate`，商店按鈕與伺服器 API 呼叫同一份判斷。
 */

import type { CommandTier } from './ApiCommands';

/** 未綁定帳號被擋時的錯誤碼（SRV-06 第 7 章） */
export const AUTH_LINK_REQUIRED = 'E795';

/** 付費入口（真錢）：未綁定一律擋 */
export const PAYMENT_ROUTES: readonly string[] = [
    '/api/v1/shop/order',
    '/api/v1/iap/google/verify',
    '/api/v1/iap/apple/verify',
];

/** 全球排行的寫入端點：未綁定一律擋（讀榜不限） */
export const GLOBAL_RANK_ROUTES: readonly string[] = [
    '/api/v1/rank/begin',
    '/api/v1/rank/submit',
];

/** 命令級別定義在 ApiCommands.ts（PROG-2-11663）；這裡沿用並轉出，舊引用不用改 */
export type { CommandTier };

/** 帳號綁定狀態：權杖的 `lnk` 或 accounts 的三個綁定欄位 */
export interface AccountLinkState {
    googleSub?: string | null;
    appleSub?: string | null;
    webSub?: string | null;
}

export function isAccountLinked(state: Readonly<AccountLinkState>): boolean {
    return Boolean(state.googleSub || state.appleSub || state.webSub);
}

/** 要檢查的動作：端點路徑，或 `/cmd` 上的命令級別（由 tierOf 判定，PROG-2-11663） */
export type LinkGatedAction =
    | { route: string }
    | { route: '/api/v1/cmd'; tier: CommandTier };

export function requiresLinkedAccount(action: Readonly<LinkGatedAction>): boolean {
    if ('tier' in action && action.tier === 'A') return true;
    return PAYMENT_ROUTES.includes(action.route) || GLOBAL_RANK_ROUTES.includes(action.route);
}

export type LinkCheck = { ok: true } | { ok: false; errorCode: typeof AUTH_LINK_REQUIRED };

/** Worker 與客戶端共用的門檻判斷；`linked` 傳權杖的 lnk===1 或 isAccountLinked(...) */
export function checkLinkRequired(action: Readonly<LinkGatedAction>, linked: boolean): LinkCheck {
    if (!linked && requiresLinkedAccount(action)) return { ok: false, errorCode: AUTH_LINK_REQUIRED };
    return { ok: true };
}

export type ClientPlatform = 'web' | 'android' | 'ios';

/**
 * 更新權杖存放位置：Web 只能是伺服器設的 HttpOnly cookie（JS 讀不到，不寫 IndexedDB／localStorage）；
 * 原生放系統安全儲存區。AuthSession（PROG-2-11666／11667）依此實作。
 */
export type RefreshTokenStorage = 'httpOnlyCookie' | 'androidKeystore' | 'iosKeychain';

export function refreshTokenStorageFor(platform: ClientPlatform): RefreshTokenStorage {
    if (platform === 'android') return 'androidKeystore';
    if (platform === 'ios') return 'iosKeychain';
    return 'httpOnlyCookie';
}

/** Web 的更新權杖 cookie 屬性（Worker 下發時使用） */
export const WEB_REFRESH_COOKIE = 'rt';
export const WEB_REFRESH_COOKIE_ATTRS = 'HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth/';
