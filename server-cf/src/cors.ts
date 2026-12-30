/**
 * 跨來源（CORS，PROG-2-12501）：瀏覽器裡的遊戲連伺服器時要過預檢。
 * - ENV=development（server-cf `npm run dev`）：本機開發主機（localhost／127.0.0.1／[::1]，任意埠）放行。
 * - 其他環境：只放行 CORS_ORIGINS（逗號分隔、逐字比對）；沒設就不加任何跨來源標頭。
 * 允許帶 cookie（Web 的更新權杖放 HttpOnly cookie，SRV-06 第 5.1.1 節第 6 點），所以 allow-origin 一律回原來源、不用 *。
 */
const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const ALLOW_HEADERS = 'content-type, authorization, x-platform, x-client-version, x-config-ver';
const ALLOW_METHODS = 'GET, POST, OPTIONS';

export function allowedOrigin(origin: string | null, env: { ENV: string; CORS_ORIGINS?: string }): string | null {
    if (!origin) return null;
    if (env.ENV === 'development') {
        try {
            const u = new URL(origin);
            if ((u.protocol === 'http:' || u.protocol === 'https:') && LOCAL_DEV_HOSTS.has(u.hostname)) return origin;
        } catch { /* 不是合法來源 */ }
    }
    const list = (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    return list.includes(origin) ? origin : null;
}

/** 預檢請求：來源放行回 204＋允許標頭；不放行回 204 但不帶 allow-origin（瀏覽器自然擋下） */
export function preflightResponse(origin: string | null): Response {
    const headers = new Headers({ vary: 'Origin' });
    if (origin) {
        headers.set('access-control-allow-origin', origin);
        headers.set('access-control-allow-credentials', 'true');
        headers.set('access-control-allow-methods', ALLOW_METHODS);
        headers.set('access-control-allow-headers', ALLOW_HEADERS);
        headers.set('access-control-max-age', '600');
    }
    return new Response(null, { status: 204, headers });
}

/** 一般回應補上跨來源標頭（只在來源放行時） */
export function withCors(res: Response, origin: string | null): Response {
    if (!origin) return res;
    const out = new Response(res.body, res);
    out.headers.set('access-control-allow-origin', origin);
    out.headers.set('access-control-allow-credentials', 'true');
    out.headers.append('vary', 'Origin');
    return out;
}
