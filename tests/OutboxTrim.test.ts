/**
 * OutboxTrim.test.ts — 命令佇列超過上限的清理（PROG-2-12731；總PM 2027-01-01 11:42）
 * 預設關閉；打開後超過上限才動：先備份、再合併同類命令（不刪紀錄），合併後還超過就提示連線。
 * 備份失敗就不動；可從備份還原。
 */
import { assert, TestSuite } from './TestRunner';
import { CommandOutbox, type CommandOutboxData } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { OUTBOX_TRIM_DEFAULT, outboxBytes, restoreOutboxBackup, trimOutbox } from '../assets/scripts/core/api/outbox/OutboxTrim';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

const earn = (seq: number, amount = 1): CommandRecord => ({ seq, name: 'wallet.earn', args: { currency: 'gold', amount, reason: 'task' }, idemKey: `k-${seq}`, configVer: 'c', ruleVer: 1, clientTime: 0 });
const other = (seq: number): CommandRecord => ({ seq, name: 'academy.study', args: { pad: 'x'.repeat(200) }, idemKey: `o-${seq}`, configVer: 'c', ruleVer: 1, clientTime: 0 });

function filled(n: number, make: (seq: number) => CommandRecord = earn): CommandOutbox {
    const o = new CommandOutbox({ compactThreshold: 1_000_000, keepHead: 10 });
    for (let i = 1; i <= n; i++) o.append(make(i));
    return o;
}

const goldOf = (data: CommandOutboxData) => data.records.reduce((s, r) => s + ((r.args as { amount?: number }).amount ?? 0), 0);

export function createOutboxTrimSuite(): TestSuite {
    const suite = new TestSuite('OutboxTrim (命令佇列清理 PROG-2-12731)');

    suite.test('預設關閉、上限 1MB：什麼都不動', async () => {
        assert.isFalse(OUTBOX_TRIM_DEFAULT.enabled);
        assert.equals(1024 * 1024, OUTBOX_TRIM_DEFAULT.limitBytes);
        const o = filled(300);
        let backups = 0;
        const r = await trimOutbox(o, { ...OUTBOX_TRIM_DEFAULT, limitBytes: 1000, backup: async () => { backups++; return true; } });
        assert.equals('off', r.kind);
        assert.equals(0, backups);
        assert.equals(300, o.size);
    });

    suite.test('打開但沒超過：不動', async () => {
        const o = filled(5);
        const r = await trimOutbox(o, { enabled: true, limitBytes: 1024 * 1024, backup: async () => true });
        assert.equals('under', r.kind);
        assert.equals(5, o.size);
    });

    suite.test('超過：先備份原樣，再合併；金幣總數不變、紀錄沒有丟', async () => {
        const o = filled(300);
        const before = o.serialize();
        let saved: CommandOutboxData | null = null;
        const r = await trimOutbox(o, { enabled: true, limitBytes: outboxBytes(o) - 1, backup: async (d) => { saved = d; return true; } });
        assert.equals('compacted', r.kind);
        assert.equals(JSON.stringify(before), JSON.stringify(saved));
        assert.isTrue(o.size < 300);
        assert.equals(goldOf(before), goldOf(o.serialize()));
        assert.equals(300, o.lastSeq);
    });

    suite.test('備份失敗：一筆都不動', async () => {
        const o = filled(300);
        const before = JSON.stringify(o.serialize());
        const r = await trimOutbox(o, { enabled: true, limitBytes: 100, backup: async () => false });
        assert.equals('backup_failed', r.kind);
        assert.equals(before, JSON.stringify(o.serialize()));
    });

    suite.test('合併後還超過：提示連線，不刪紀錄', async () => {
        const o = filled(50, other);
        let prompted = 0;
        const r = await trimOutbox(o, { enabled: true, limitBytes: 100, backup: async () => true, onStillOver: () => { prompted++; } });
        assert.equals('still_over', r.kind);
        assert.equals(1, prompted);
        assert.equals(50, o.size);
    });

    suite.test('從備份還原：回到清理前', async () => {
        const o = filled(300);
        let saved: CommandOutboxData | null = null;
        await trimOutbox(o, { enabled: true, limitBytes: outboxBytes(o) - 1, backup: async (d) => { saved = d; return true; } });
        const restored = restoreOutboxBackup(o, saved);
        assert.isTrue(restored);
        assert.equals(300, o.size);
    });

    return suite;
}
