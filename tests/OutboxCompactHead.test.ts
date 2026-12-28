// PROG-2-12720：合併不碰「正要送出的那一批」（總PM 12/28 03:30；使用者 12/28 10:26「按照你的建議去做」）
/**
 * 鎖住：outbox 合併時，前 COMMAND_BATCH_MAX 筆（下一批要送、可能已送出等確認）原封不動，
 * 只合併後面的；合併後的紀錄序號範圍連續（merged.fromSeq..seq），伺服器才算得出連號。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { TestSuite, assert } from './TestRunner';
import { COMMAND_BATCH_MAX, CommandOutbox, WALLET_EARN_COMPACT_RULE } from '../assets/scripts/core/api/outbox/CommandOutbox';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

const earn = (seq: number): CommandRecord => ({ seq, name: 'wallet.earn', args: { currency: 'gold', amount: 1, reason: 'task' }, idemKey: `k${seq}`, configVer: 'c', ruleVer: 38, clientTime: 0 });

export function createOutboxCompactHeadSuite(): TestSuite {
    const suite = new TestSuite('OutboxCompactHead');

    suite.test('前一批原封不動，後面的才合併，範圍連續', () => {
        const box = new CommandOutbox({ compactThreshold: 100000, rules: [WALLET_EARN_COMPACT_RULE] });
        const total = COMMAND_BATCH_MAX + 50;
        for (let i = 1; i <= total; i++) box.append(earn(i));
        box.compact();
        const all = box.peekBatch(100000);
        const head = all.slice(0, COMMAND_BATCH_MAX);
        assert.equals(COMMAND_BATCH_MAX, head.filter((r) => !r.merged).length, '前一批沒被合併');
        assert.equals(COMMAND_BATCH_MAX, head[head.length - 1].seq);
        const tail = all.slice(COMMAND_BATCH_MAX);
        assert.equals(1, tail.length, '後面 50 筆合成一筆');
        assert.equals(COMMAND_BATCH_MAX + 1, tail[0].merged?.fromSeq);
        assert.equals(total, tail[0].seq);
        assert.equals(50, tail[0].merged?.count);
    });

    return suite;
}
