// PROG-2-12716：命令佇列不跟著存檔上傳、超過 2000 筆提示一次（總PM 12/27 23:20 第 1 件；使用者 12/27 22:17「繼續」）
/**
 * 鎖住：
 * - 雲端同步送出的存檔（基準與目前）不帶 commandOutbox，命令另走命令上傳，不重傳一次。
 * - 衝突時伺服器回來的存檔就算帶著舊的 commandOutbox，也不套進記憶體；本機佇列原封不動，下次存檔照樣帶自己的佇列。
 * - 佇列超過 2000 筆只提示一次，回到門檻以下再超過才再提示；不擋玩、不丟紀錄。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { TestSuite, assert } from './TestRunner';
import { CloudSaveSync } from '../assets/scripts/core/managers/CloudSaveSync';
import type { PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import type { SaveSyncOutcome } from '../assets/scripts/core/systems/SyncManager';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { OutboxSaveStore } from '../assets/scripts/core/api/outbox/OutboxSaveStore';
import { OUTBOX_SIZE_HINT_THRESHOLD, OutboxSizeHint } from '../assets/scripts/core/api/outbox/OutboxSizeHint';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

const rec = (seq: number): CommandRecord => ({ seq, name: 'nurture.step', args: { s: seq }, idemKey: `k${seq}`, configVer: 'c1', ruleVer: 38, clientTime: 0 });

export function createOutboxUploadStripSuite(): TestSuite {
    const suite = new TestSuite('OutboxUploadStrip');

    suite.test('雲端同步不帶 commandOutbox（基準與目前都拿掉）', async () => {
        const calls: Array<{ base: object; current: object }> = [];
        const cloud = new CloudSaveSync({ isServerConfigured: () => true, syncDelta: async (base, current) => { calls.push({ base, current }); return { status: 'synced' }; } },
            { applySnapshot: async () => undefined }, () => undefined);
        cloud.onLoaded({ savedAt: 'a', discoveryLevel: 1, commandOutbox: { v: 1, ackedSeq: 0, records: [rec(1)] } } as unknown as PlayerSaveSnapshot);
        await cloud.onSaved({ savedAt: 'b', discoveryLevel: 2, commandOutbox: { v: 1, ackedSeq: 0, records: [rec(1), rec(2)] } } as unknown as PlayerSaveSnapshot);
        assert.equals(1, calls.length);
        assert.equals(undefined, (calls[0].base as Record<string, unknown>).commandOutbox, '基準');
        assert.equals(undefined, (calls[0].current as Record<string, unknown>).commandOutbox, '目前');
        assert.equals(2, (calls[0].current as { discoveryLevel: number }).discoveryLevel);
    });

    suite.test('衝突時伺服器存檔帶舊佇列：不套進記憶體，本機佇列不遺失', async () => {
        const outbox = new CommandOutbox();
        outbox.append(rec(1)); outbox.append(rec(2));
        const applied: Array<Record<string, unknown>> = [];
        const written: Array<Record<string, unknown>> = [];
        const store = new OutboxSaveStore({
            save: async (s: PlayerSaveSnapshot) => { written.push(s as unknown as Record<string, unknown>); },
            load: async () => null, loadRev: async () => 0, lastLoadRecoveredFromBackup: () => false,
        } as never, outbox);
        const cloud = new CloudSaveSync({ isServerConfigured: () => true, syncDelta: async () => ({ status: 'synced' }) },
            { applySnapshot: async (s) => { applied.push(s as unknown as Record<string, unknown>); await store.save(s); } }, () => undefined);
        const outcome: SaveSyncOutcome = { status: 'server-wins', snapshot: { savedAt: 's', discoveryLevel: 9, commandOutbox: { v: 1, ackedSeq: 0, records: [rec(1)] } }, reason: 'x' };
        await cloud.onConflictResolved(outcome);
        assert.equals(1, applied.length);
        assert.equals(undefined, applied[0].commandOutbox, '伺服器那份的佇列不套進記憶體');
        assert.equals(2, outbox.size, '本機佇列兩筆都在');
        const box = written[0].commandOutbox as { records: CommandRecord[] };
        assert.equals('1,2', box.records.map((r) => r.seq).join(','), '下次存檔帶的是本機佇列');
    });

    suite.test('確認過的命令重送時不會重複留在佇列（ack 後才刪、同序號不重複）', () => {
        const outbox = new CommandOutbox();
        for (let i = 1; i <= 3; i++) outbox.append(rec(i));
        const first = outbox.peekBatch();
        const again = outbox.peekBatch();
        assert.equals('1,2,3', again.map((r) => r.seq).join(','), '沒收到確認前重送同一批，內容不變');
        assert.equals(3, first.length);
        outbox.ack(2);
        assert.equals('3', outbox.peekBatch().map((r) => r.seq).join(','), '確認到 2 後只剩 3');
        outbox.ack(2);
        assert.equals(1, outbox.size, '重複確認不影響');
    });

    suite.test('超過 2000 筆提示一次；降回門檻以下再超過才再提示', () => {
        assert.equals(2000, OUTBOX_SIZE_HINT_THRESHOLD);
        let shown = 0;
        const hint = new OutboxSizeHint(() => { shown++; });
        hint.check(2000); assert.equals(0, shown, '剛好 2000 不提示');
        hint.check(2001); hint.check(2500); assert.equals(1, shown, '超過只提示一次');
        hint.check(100); hint.check(2001); assert.equals(2, shown, '降回去再超過才再提示');
    });

    return suite;
}
