/**
 * LocalSeed.test.ts — 本機種子推導（PROG-2-12472，SRV-01 doc_spec_1609 第 6.1 節第 4 條、TC-SRV-SYNC-17）
 * 預發種子用完後，本機種子＝deriveLocalSeed(該批最後一個預發種子, seq)，客戶端與伺服器算出同一個值。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { assert, TestSuite } from './TestRunner';
import { deriveLocalSeed, LOCAL_SEED_DOMAIN } from '../assets/scripts/shared/api/LocalSeed';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodeCrypto = require('crypto') as typeof import('crypto');

/** 用 Node 內建 SHA-256 獨立算一次，確認共用實作的輸入格式與取值方式 */
function reference(last: number, seq: number): number {
    const digest = nodeCrypto.createHash('sha256').update(`${LOCAL_SEED_DOMAIN}|${last}|${seq}`, 'utf8').digest();
    return digest.readUInt32BE(0);
}

export function createLocalSeedSuite(): TestSuite {
    const suite = new TestSuite('LocalSeed (本機種子推導 PROG-2-12472)');

    suite.test('與 Node SHA-256 參考值一致（輸入格式固定）', () => {
        for (const [last, seq] of [[0, 1], [123456789, 42], [4294967295, 100000]] as const) {
            assert.equals(reference(last, seq), deriveLocalSeed(last, seq));
        }
    });

    suite.test('同輸入同輸出；seq 或種子不同就不同', () => {
        const a = deriveLocalSeed(777, 10);
        assert.equals(a, deriveLocalSeed(777, 10));
        assert.isTrue(a !== deriveLocalSeed(777, 11), 'seq 不同應不同');
        assert.isTrue(a !== deriveLocalSeed(778, 10), '種子不同應不同');
    });

    suite.test('結果是 uint32', () => {
        for (let seq = 0; seq < 50; seq++) {
            const v = deriveLocalSeed(31337, seq);
            assert.isTrue(Number.isInteger(v) && v >= 0 && v <= 0xffffffff, `seq ${seq} 得 ${v}`);
        }
    });

    suite.test('不合法輸入丟錯（種子須為 uint32、seq 須為非負整數）', () => {
        for (const [last, seq] of [[-1, 0], [1.5, 0], [2 ** 32, 0], [1, -1], [1, 0.5]] as const) {
            let threw = false;
            try { deriveLocalSeed(last, seq); } catch { threw = true; }
            assert.isTrue(threw, `${last}, ${seq} 應丟錯`);
        }
    });

    return suite;
}
