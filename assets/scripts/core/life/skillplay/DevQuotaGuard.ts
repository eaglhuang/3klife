// @spec-source → 生活圈開發旗標；PROG-2-12179
/**
 * DevQuotaGuard — resetQuota 開發旗標的守衛（純邏輯）：
 * 只有預覽模式（cc/env 的 PREVIEW）或本機網址（localhost／127.0.0.1，7456 瀏覽器預覽）且網址帶 ?lifeProto 與 resetQuota=1 才生效；
 * 正式版與公開版（網址會自動帶 lifeProto）一律不能繞過練習次數限制。
 */
export function isLocalHost(hostname: string): boolean {
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1' || hostname.endsWith('.localhost');
}

export function devResetQuotaAllowed(isPreview: boolean, search: string, hostname = ''): boolean {
    if (!isPreview && !isLocalHost(hostname)) return false;
    try {
        const q = new URLSearchParams(search);
        return q.get('lifeProto') !== null && q.get('resetQuota') === '1';
    } catch {
        return false;
    }
}
