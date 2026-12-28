/**
 * CommandOutbox.test.ts — 命令 outbox 持久化、壓縮不丟、跟存檔同一次寫入（PROG-2-11662，doc_spec_1609 §2）
 */
import { assert, TestSuite } from './TestRunner';
import { CommandOutbox, COMMAND_BATCH_MAX } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { OutboxSaveStore, OUTBOX_SAVE_FIELD } from '../assets/scripts/core/api/outbox/OutboxSaveStore';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { createPlayerSaveSnapshot, PLAYER_SAVE_KEY, PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

function rec(seq: number, name = 'wallet.earn', args: unknown = { currency: 'gold', amount: 1, reason: 'task' }, seed?: number): CommandRecord {
    return {
        seq, name, args, idemKey: `k${seq}`, configVer: 'cfg', ruleVer: 1, clientTime: seq,
        ...(seed !== undefined ? { seedRef: { kind: 'local' as const, seed } } : {}),
    };
}

function snapshot() {
    return createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(0));
}

export function createCommandOutboxSuite(): TestSuite {
    const suite = new TestSuite('CommandOutbox (命令 outbox 持久化 PROG-2-11662)');

    suite.test('超過 10 筆不清空；未達門檻時一筆不少，依序取批次並確認', () => {
        const outbox = new CommandOutbox({ compactThreshold: 1000 });
        for (let i = 1; i <= 300; i++) outbox.append(rec(i, 'item.grant', { itemId: 'a', qty: 1 }));
        assert.equals(300, outbox.size);
        const batch = outbox.peekBatch();
        assert.equals(COMMAND_BATCH_MAX, batch.length);
        assert.equals(1, batch[0].seq);
        assert.equals(200, outbox.ack(200));
        assert.equals(100, outbox.size);
        assert.equals(201, outbox.peekBatch(1)[0].seq);
        assert.equals(0, outbox.ack(150), '確認序號不倒退');
        assert.equals(300, outbox.lastSeq);
    });

    suite.test('序號須遞增；同冪等鍵重送不重複加入', () => {
        const outbox = new CommandOutbox();
        outbox.append(rec(1));
        outbox.append({ ...rec(2), idemKey: 'k1' });
        assert.equals(1, outbox.size);
        let threw = false;
        try { outbox.append(rec(1)); } catch { threw = true; }
        assert.isTrue(threw);
    });

    suite.test('超過門檻只合併同幣別免費收入；有亂數的命令（戰鬥、抽取）不合併', () => {
        const outbox = new CommandOutbox({ compactThreshold: 5, keepHead: 0 }); // 只測合併規則；前一批不動另見 OutboxCompactHead
        outbox.append(rec(1));
        outbox.append(rec(2));
        outbox.append(rec(3, 'battle.resolve', { stageId: 's' }, 77));
        outbox.append(rec(4));
        outbox.append(rec(5));
        outbox.append(rec(6, 'wallet.earn', { currency: 'grain', amount: 2, reason: 'task' }));
        // 第 6 筆超過門檻 → 合併 1+2、4+5，其餘保留
        const all = outbox.peekBatch();
        assert.equals(4, all.length);
        assert.equals(2, (all[0].args as { amount: number }).amount);
        assert.equals(1, all[0].merged?.fromSeq);
        assert.equals('k1', all[0].merged?.firstIdemKey);
        assert.equals(2, all[0].merged?.count);
        assert.equals(2, all[0].seq);
        assert.equals('battle.resolve', all[1].name);
        assert.equals(77, all[1].seedRef && all[1].seedRef.kind === 'local' ? all[1].seedRef.seed : -1);
        assert.equals(5, all[2].seq);
        assert.equals('grain', (all[3].args as { currency: string }).currency);
        // 再合併：已合併的那筆會累加筆數
        outbox.append(rec(7, 'wallet.earn', { currency: 'grain', amount: 3, reason: 'task' }));
        assert.equals(1, outbox.compact());
        const last = outbox.peekBatch().pop()!;
        assert.equals(5, (last.args as { amount: number }).amount);
        assert.equals(6, last.merged?.fromSeq);
    });

    suite.test('序列化還原：略過格式錯誤與已確認的紀錄', () => {
        const outbox = new CommandOutbox();
        for (let i = 1; i <= 3; i++) outbox.append(rec(i, 'item.grant', {}));
        outbox.ack(1);
        const data = outbox.serialize();
        const copy = new CommandOutbox();
        const result = copy.restore({ ...data, records: [...data.records, { bad: true }, rec(1, 'item.grant', {})] });
        assert.equals(2, result.restored);
        assert.equals(2, result.dropped);
        assert.equals(1, copy.ackedSeq);
        assert.equals(3, copy.lastSeq);
        assert.equals(0, new CommandOutbox().restore(null).restored);
    });

    suite.test('命令紀錄跟存檔同一次寫入；重開後 outbox 還在、序號接著編、快照不帶 outbox 欄位', async () => {
        const storage = new MemoryStorageAdapter();
        const outbox = new CommandOutbox();
        let api: LocalApiAdapter | null = null;
        const store = new OutboxSaveStore(new PlayerSaveService(storage), outbox, (seq) => api?.syncRecordSeq(seq));
        api = new LocalApiAdapter({ now: () => 9, onCommandRecord: (r) => outbox.append(r) });
        api.register('item.grant', () => ({ result: {} }));
        for (let i = 0; i < 12; i++) assert.isTrue((await api.cmd('item.grant', { itemId: 'a', qty: 1 }, { idemKey: `g${i}` })).ok);
        assert.equals(12, outbox.size);

        let writes = 0;
        const origSet = storage.set.bind(storage);
        storage.set = async <T>(key: string, value: T) => { if (key === PLAYER_SAVE_KEY) writes += 1; return origSet(key, value); };
        await store.save(snapshot(), 1);
        assert.equals(1, writes, '存檔只寫一次，outbox 在同一份');
        const raw = await storage.get<Record<string, unknown>>(PLAYER_SAVE_KEY);
        assert.equals(12, ((raw?.[OUTBOX_SAVE_FIELD] as { records: unknown[] }).records).length);

        // 模擬重開：新 outbox、新 adapter，從同一份儲存讀回
        const outbox2 = new CommandOutbox();
        let api2: LocalApiAdapter | null = null;
        const store2 = new OutboxSaveStore(new PlayerSaveService(storage), outbox2, (seq) => api2?.syncRecordSeq(seq));
        api2 = new LocalApiAdapter({ now: () => 10, onCommandRecord: (r) => outbox2.append(r) });
        api2.register('item.grant', () => ({ result: {} }));
        const loaded = await store2.load();
        assert.isTrue(loaded !== null);
        assert.equals(undefined, (loaded as unknown as Record<string, unknown>)[OUTBOX_SAVE_FIELD]);
        assert.equals(12, outbox2.size);
        assert.isTrue((await api2.cmd('item.grant', { itemId: 'b', qty: 1 }, { idemKey: 'after' })).ok);
        assert.equals(13, outbox2.lastSeq);
        assert.equals(13, outbox2.size);
    });

    suite.test('createLocalApi 包上 OutboxSaveStore 後 save.* 命令照常運作', async () => {
        const outbox = new CommandOutbox();
        const storage = new MemoryStorageAdapter();
        const bundle = createLocalApi(new OutboxSaveStore(new PlayerSaveService(storage), outbox), { now: () => 1 });
        const write = await bundle.api.cmd('save.full', { snapshot: snapshot() }, { idemKey: 's1' });
        assert.isTrue(write.ok);
        const raw = await storage.get<Record<string, unknown>>(PLAYER_SAVE_KEY);
        assert.isTrue(raw !== null && OUTBOX_SAVE_FIELD in raw);
    });

    return suite;
}
