/**
 * LocalSeed — 本機種子推導（PROG-2-12472，SRV-01 doc_spec_1609 第 6.1 節第 4 條）
 * 預發種子用完後，客戶端不得自己產生亂數當種子；本機種子固定由「該批最後一個預發種子＋命令 seq」雜湊推導，
 * 伺服器用同一份程式重算驗證。好比 Unity 用同一個 System.Random 種子在兩台機器跑出同一串數字。
 */
import { sha256, utf8Encode } from '../foundation/Sha256';

/** 雜湊輸入的固定前綴；改格式要換版本號，否則兩端算出不同值 */
export const LOCAL_SEED_DOMAIN = '3klife.localSeed.v1';

const UINT32_MAX = 0xffffffff;

/** deriveLocalSeed(lastIssuedSeed, seq)：SHA-256(`${LOCAL_SEED_DOMAIN}|${last}|${seq}`) 前 4 位元組（大端序）→ uint32 */
export function deriveLocalSeed(lastIssuedSeed: number, seq: number): number {
    if (!Number.isInteger(lastIssuedSeed) || lastIssuedSeed < 0 || lastIssuedSeed > UINT32_MAX) {
        throw new Error(`deriveLocalSeed: lastIssuedSeed 須為 uint32，得到 ${lastIssuedSeed}`);
    }
    if (!Number.isInteger(seq) || seq < 0) throw new Error(`deriveLocalSeed: seq 須為非負整數，得到 ${seq}`);
    const d = sha256(utf8Encode(`${LOCAL_SEED_DOMAIN}|${lastIssuedSeed}|${seq}`));
    return ((d[0] << 24) | (d[1] << 16) | (d[2] << 8) | d[3]) >>> 0;
}
