/**
 * LocalResultHash.test.ts — 客戶端 B 級命令附 localResultHash（PROG-2-12289，doc_spec_1609 SRV-01 第 3、4.1 節）
 * 伺服器（server-cf ReplayRunner）重演 wallet.earn 的產出是 { [幣別]: 數量 }，摘要＝commandResultHash('wallet.earn', 產出)；
 * 客戶端必須算出同一個值，否則伺服器抽查時會誤判為 E700。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerWalletCommands, type WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { commandResultHash } from '../assets/scripts/shared/api/CommandResultHash';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

function fakeWallet(): WalletAuthority {
    const bal: Record<string, number> = { gold: 50 };
    return {
        balance: (c) => bal[c] ?? 0,
        spend: (c, n) => { if ((bal[c] ?? 0) < n) return false; bal[c] -= n; return true; },
        snapshot: () => ({ ...bal }),
        credit: (c, n) => { bal[c] = (bal[c] ?? 0) + n; },
    };
}

function rig(): { adapter: LocalApiAdapter; records: CommandRecord[] } {
    const records: CommandRecord[] = [];
    const adapter = new LocalApiAdapter({ now: () => 1_000, onCommandRecord: (r) => records.push(r), configVer: () => 'cfg-1' });
    const wallet = fakeWallet();
    registerWalletCommands(adapter, () => wallet);
    return { adapter, records };
}

export function createLocalResultHashSuite(): TestSuite {
    const suite = new TestSuite('LocalResultHash');

    suite.test('wallet.earn 的紀錄帶 localResultHash，等於伺服器重演的摘要', async () => {
        const { adapter, records } = rig();
        assert.isTrue((await adapter.cmd('wallet.earn', { currency: 'gold', amount: 100, reason: 'task' }, { idemKey: 'e1' })).ok);
        assert.equals(1, records.length);
        assert.equals(commandResultHash('wallet.earn', { gold: 100 }), records[0].localResultHash);
        // 與伺服器測試、CommandResultHash 黃金值同一個
        assert.equals('dd714901f4085fbbccf7dab1f395c014ed08b2d6995d37f1168326e0aa7ae16f', records[0].localResultHash);
    });

    suite.test('摘要只看產出，不看入帳後的餘額', async () => {
        const a = rig();
        const b = rig();
        await b.adapter.cmd('wallet.earn', { currency: 'gold', amount: 7, reason: 'x' }, { idemKey: 'pre' });
        await a.adapter.cmd('wallet.earn', { currency: 'gold', amount: 100, reason: 'task' }, { idemKey: 'e1' });
        await b.adapter.cmd('wallet.earn', { currency: 'gold', amount: 100, reason: 'task' }, { idemKey: 'e2' });
        assert.equals(a.records[0].localResultHash, b.records[1].localResultHash);
    });

    suite.test('處理器沒回報產出的命令不帶 localResultHash', async () => {
        const records: CommandRecord[] = [];
        const adapter = new LocalApiAdapter({ now: () => 1, onCommandRecord: (r) => records.push(r) });
        adapter.register('item.grant', () => ({ result: { ok: 1 } }));
        assert.isTrue((await adapter.cmd('item.grant', { itemId: 'a', qty: 1 }, { idemKey: 'g1' })).ok);
        assert.equals(1, records.length);
        assert.equals(undefined, records[0].localResultHash);
    });

    suite.test('處理器回報產出時，任何 B 級命令都附摘要', async () => {
        const records: CommandRecord[] = [];
        const adapter = new LocalApiAdapter({ now: () => 1, onCommandRecord: (r) => records.push(r) });
        adapter.register('item.grant', () => ({ result: { ok: 1 }, output: { a: 1 } }));
        await adapter.cmd('item.grant', { itemId: 'a', qty: 1 }, { idemKey: 'g1' });
        assert.equals(commandResultHash('item.grant', { a: 1 }), records[0].localResultHash);
    });

    return suite;
}
