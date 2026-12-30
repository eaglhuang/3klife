/**
 * CommandResultHash.test.ts — B 級命令結果摘要（PROG-2-11669 M3，doc_spec_1609 SRV-01 第 3、4 章）
 * 客戶端算 localResultHash、伺服器重演後算同一個摘要比對；兩邊必須用同一個函式。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { assert, TestSuite } from './TestRunner';
import { commandResultHash } from '../assets/scripts/shared/api/CommandResultHash';

export function createCommandResultHashSuite(): TestSuite {
    const suite = new TestSuite('CommandResultHash');

    suite.test('物件鍵順序不同，摘要相同', () => {
        const a = commandResultHash('wallet.earn', { gold: 100, silver: 2 });
        const b = commandResultHash('wallet.earn', { silver: 2, gold: 100 });
        assert.equals(a, b);
        assert.equals(a.length, 64);
    });

    suite.test('命令名或結果不同，摘要不同', () => {
        const base = commandResultHash('wallet.earn', { gold: 100 });
        assert.notEquals(base, commandResultHash('grain.grant', { gold: 100 }));
        assert.notEquals(base, commandResultHash('wallet.earn', { gold: 101 }));
    });

    suite.test('固定值（客戶端與伺服器跨版本對照用）', () => {
        // 改這個值等於改摘要格式：要換 COMMAND_RESULT_HASH_PREFIX，並讓伺服器同時認新舊兩版
        assert.equals('dd714901f4085fbbccf7dab1f395c014ed08b2d6995d37f1168326e0aa7ae16f', commandResultHash('wallet.earn', { gold: 100 }));
    });

    return suite;
}
