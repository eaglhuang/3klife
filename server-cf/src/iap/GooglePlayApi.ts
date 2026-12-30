/**
 * Google Play Developer API 的最小介面（SRV-02 第 6 章；PROG-2-11673）。
 * 正式版用服務帳號（GOOGLE_SERVICE_ACCOUNT_JSON，secret）換 OAuth 權杖；測試換成假實作，不連外。
 *
 * Unity 對照：像 Unity IAP 的 CrossPlatformValidator，只是驗證搬到伺服器、改打 Google 的 REST API。
 */
import { b64url } from '../auth/jwt';

/** products.get 回傳中我們用到的欄位（purchaseState：0 已購買、1 已取消、2 待付款） */
export interface GoogleProductPurchase {
    purchaseState: number;
    consumptionState?: number;
    orderId?: string;
    obfuscatedExternalAccountId?: string;
}

export interface GoogleVoidedPurchase {
    purchaseToken: string;
    orderId?: string;
    voidedTimeMillis: number;
}

export interface GooglePlayApi {
    getProduct(sku: string, purchaseToken: string): Promise<GoogleProductPurchase | null>;
    /** 成功回 true；已 consume 過也算成功 */
    consume(sku: string, purchaseToken: string): Promise<boolean>;
    /** startTimeMs 之後被作廢的購買（退款、取消、爭議） */
    listVoided(startTimeMs: number): Promise<GoogleVoidedPurchase[]>;
}

interface ServiceAccount {
    client_email: string;
    private_key: string;
    token_uri?: string;
}

const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';

function pemToDer(pem: string): ArrayBuffer {
    const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    const bin = atob(body);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
}

export class GooglePlayHttpApi implements GooglePlayApi {
    private token: { value: string; until: number } | undefined;
    private readonly sa: ServiceAccount;

    constructor(
        private readonly packageName: string,
        serviceAccountJson: string,
        private readonly fetcher: typeof fetch = fetch,
        private readonly now: () => number = () => Date.now(),
    ) {
        this.sa = JSON.parse(serviceAccountJson) as ServiceAccount;
    }

    private async accessToken(): Promise<string> {
        const now = this.now();
        if (this.token && now < this.token.until) return this.token.value;
        const tokenUri = this.sa.token_uri ?? 'https://oauth2.googleapis.com/token';
        const iat = Math.floor(now / 1000);
        const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
        const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iss: this.sa.client_email, scope: SCOPE, aud: tokenUri, iat, exp: iat + 3600 })}`;
        const key = await crypto.subtle.importKey('pkcs8', pemToDer(this.sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
        const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
        const res = await this.fetcher(tokenUri, {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${unsigned}.${b64url(sig)}`,
        });
        if (!res.ok) throw new Error(`google oauth ${res.status}`);
        const body = (await res.json()) as { access_token: string; expires_in?: number };
        this.token = { value: body.access_token, until: now + ((body.expires_in ?? 3600) - 60) * 1000 };
        return body.access_token;
    }

    private async call(method: string, path: string): Promise<Response> {
        return this.fetcher(`${API}/${encodeURIComponent(this.packageName)}${path}`, {
            method,
            headers: { authorization: `Bearer ${await this.accessToken()}` },
        });
    }

    async getProduct(sku: string, purchaseToken: string): Promise<GoogleProductPurchase | null> {
        const res = await this.call('GET', `/purchases/products/${encodeURIComponent(sku)}/tokens/${encodeURIComponent(purchaseToken)}`);
        if (res.status === 404 || res.status === 400 || res.status === 410) return null;
        if (!res.ok) throw new Error(`google products.get ${res.status}`);
        return (await res.json()) as GoogleProductPurchase;
    }

    async consume(sku: string, purchaseToken: string): Promise<boolean> {
        const res = await this.call('POST', `/purchases/products/${encodeURIComponent(sku)}/tokens/${encodeURIComponent(purchaseToken)}:consume`);
        return res.ok;
    }

    async listVoided(startTimeMs: number): Promise<GoogleVoidedPurchase[]> {
        const out: GoogleVoidedPurchase[] = [];
        let pageToken: string | undefined;
        do {
            const q = `?startTime=${startTimeMs}${pageToken ? `&token=${encodeURIComponent(pageToken)}` : ''}`;
            const res = await this.call('GET', `/purchases/voidedpurchases${q}`);
            if (!res.ok) throw new Error(`google voidedpurchases ${res.status}`);
            const body = (await res.json()) as { voidedPurchases?: Array<{ purchaseToken: string; orderId?: string; voidedTimeMillis: string }>; tokenPagination?: { nextPageToken?: string } };
            for (const v of body.voidedPurchases ?? []) out.push({ purchaseToken: v.purchaseToken, orderId: v.orderId, voidedTimeMillis: Number(v.voidedTimeMillis) });
            pageToken = body.tokenPagination?.nextPageToken;
        } while (pageToken);
        return out;
    }
}
