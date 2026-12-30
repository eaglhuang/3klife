/**
 * 更新權杖、玩家 id 與雜湊（doc_spec_1614 SRV-06 第 5.1 節、doc_spec_1615 SRV-07 第 3.1 節）。
 */
import { b64url } from './jwt';

/** 更新權杖 30 天，每次換發就作廢舊的（輪替） */
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function randomToken(bytes = 32): string {
    const buf = new Uint8Array(bytes);
    crypto.getRandomValues(buf);
    return b64url(buf);
}

export async function sha256Hex(text: string): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** ULID（時間 48 bit＋亂數 80 bit），玩家 id＝`p_`＋ULID，也是 PlayerAuthority 的 DO 名稱 */
export function ulid(now: number): string {
    let t = now;
    let time = '';
    for (let i = 0; i < 10; i++) {
        time = CROCKFORD[t % 32] + time;
        t = Math.floor(t / 32);
    }
    const rnd = new Uint8Array(16);
    crypto.getRandomValues(rnd);
    let r = '';
    for (let i = 0; i < 16; i++) r += CROCKFORD[rnd[i] % 32];
    return time + r;
}

export function newPlayerId(now: number): string {
    return `p_${ulid(now)}`;
}

/** deviceId：安裝時產生的隨機 UUID，最多 64 字、只允許英數與 - _ */
export function isValidDeviceId(id: unknown): id is string {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(id);
}
