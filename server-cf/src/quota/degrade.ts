/**
 * 免費額度用完時的降級（doc_spec_1611 SRV-02 第 9.1 節、doc_spec_1616 SRV-08 第 6.1.1 節）。
 *
 * - normal：照常。
 * - degraded：A 級照常；B 級命令上傳回 E709（ok:true，只是本次不收）；台詞只用本機台詞包。
 * - exhausted：連 A 級也無法處理，回 429＋E008（scope:'global'），不扣款、不發貨。
 *
 * 模式來源：KV `cfg:quota-mode`（由監控或營運寫入，每個 isolate 快取 60 秒）＞ 環境變數 QUOTA_MODE ＞ normal。
 * KV 免費版每日只能寫 1,000 次，所以不逐次計數；觸發條件與寫入者見 SRV-08 第 6.4 節（PROG-2-11677）。
 */
export type QuotaMode = 'normal' | 'degraded' | 'exhausted';

export type QuotaRouteKind = 'tierA' | 'commandsUpload' | 'dialogue' | 'other';

export type QuotaDecision =
    | { action: 'pass' }
    | { action: 'degradeB' }
    | { action: 'localDialogueOnly' }
    | { action: 'globalBusy' };

export const QUOTA_MODE_KV_KEY = 'cfg:quota-mode';

export function parseQuotaMode(raw: string | null | undefined): QuotaMode | undefined {
    return raw === 'normal' || raw === 'degraded' || raw === 'exhausted' ? raw : undefined;
}

export function decideQuota(mode: QuotaMode, kind: QuotaRouteKind): QuotaDecision {
    if (mode === 'normal') return { action: 'pass' };
    if (mode === 'exhausted') return { action: 'globalBusy' };
    switch (kind) {
        case 'commandsUpload':
            return { action: 'degradeB' };
        case 'dialogue':
            return { action: 'localDialogueOnly' };
        default:
            return { action: 'pass' };
    }
}

export function quotaRouteKind(path: string, tier?: string): QuotaRouteKind {
    if (path === '/api/v1/commands') return 'commandsUpload';
    if (path.startsWith('/api/v1/dialogue/')) return 'dialogue';
    if (tier === 'A' || path === '/api/v1/shop/order' || path.startsWith('/api/v1/iap/') || path.startsWith('/pay/')) return 'tierA';
    return 'other';
}

let cache: { mode: QuotaMode; until: number } | undefined;

export function resetQuotaModeCache(): void {
    cache = undefined;
}

export async function readQuotaMode(kv: KVNamespace, fallback: string | undefined, now: number): Promise<QuotaMode> {
    if (cache && now < cache.until) return cache.mode;
    let mode: QuotaMode | undefined;
    try {
        mode = parseQuotaMode(await kv.get(QUOTA_MODE_KV_KEY));
    } catch {
        mode = undefined;
    }
    const resolved = mode ?? parseQuotaMode(fallback) ?? 'normal';
    cache = { mode: resolved, until: now + 60_000 };
    return resolved;
}
