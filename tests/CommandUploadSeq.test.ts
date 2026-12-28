/**
 * CommandUploadSeq.test.ts — 上傳序號的客戶端側（伺服器側與兩邊串接在 server-cf/test/upload-seq.test.ts）。
 * 假伺服器用舊版嚴格連號規則，鎖住「新客戶端對舊伺服器」：連號照常、缺號被拒但紀錄不丟。
 */
import { assert, TestSuite } from './TestRunner';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { uploadOutbox } from '../assets/scripts/core/api/remote/CommandUploader';
import type { HttpTransport } from '../assets/scripts/core/api/remote/HttpTransport';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

function earn(seq: number): CommandRecord {
    return { seq, name: 'wallet.earn', args: { currency: 'gold', amount: 1, reason: 'T' }, idemKey: `k${seq}`, configVer: 'c1', ruleVer: 7, clientTime: seq };
}

/** 舊伺服器：seq 必須從水位 +1 連續；lose＝收下但回應遺失 */
class OldServer {
    public ackedSeq = 0;
    public lose = false;
    public sent: CommandRecord[] = [];
    public readonly transport = {
        post: async (_path: string, body: unknown) => {
            this.sent = (body as { commands: CommandRecord[] }).commands;
            let expect = this.ackedSeq + 1;
            for (const r of this.sent) {
                if (r.seq <= this.ackedSeq) continue;
                if (r.seq !== expect++) return { kind: 'http', status: 200, body: { ok: false, errorCode: 'E001' } };
            }
            this.ackedSeq = Math.max(this.ackedSeq, this.sent[this.sent.length - 1].seq);
            if (this.lose) return { kind: 'network' };
            return { kind: 'http', status: 200, body: { ok: true, ackSeq: this.ackedSeq, saveRev: 0 } };
        },
    } as unknown as HttpTransport;
}

const upload = (outbox: CommandOutbox, server: OldServer) => uploadOutbox(outbox, server.transport, 't', { baseRev: 0 }, { config: '' });

export function createCommandUploadSeqSuite(): TestSuite {
    const suite = new TestSuite('CommandUploadSeq (上傳序號)');

    suite.test('封包帶 prevSeq（第一筆＝ackedSeq），存檔內的紀錄不寫 prevSeq', async () => {
        const outbox = new CommandOutbox();
        outbox.restore({ v: 1, ackedSeq: 4, records: [earn(7), earn(9)] });
        const server = new OldServer();
        server.ackedSeq = 4;
        await upload(outbox, server);
        assert.equals('4,7', server.sent.map((r) => r.prevSeq).join(','));
        assert.isTrue(outbox.serialize().records.every((r) => r.prevSeq === undefined));
    });

    suite.test('舊伺服器：連號照常上傳；缺號被拒，紀錄原封不動', async () => {
        const ok = new CommandOutbox();
        ok.append(earn(1));
        assert.equals('ok', (await upload(ok, new OldServer())).kind);
        assert.equals(0, ok.size);
        const gapped = new CommandOutbox();
        gapped.append(earn(1));
        gapped.append(earn(3));
        assert.equals('rejected', (await upload(gapped, new OldServer())).kind);
        assert.equals(2, gapped.size);
    });

    suite.test('送出過（回應遺失）的紀錄不再合併，重開後仍記得', async () => {
        const server = new OldServer();
        server.lose = true;
        const first = new CommandOutbox({ compactThreshold: 2 });
        first.append(earn(1));
        first.append(earn(2));
        await upload(first, server);
        const outbox = new CommandOutbox({ compactThreshold: 2 });
        outbox.restore(first.serialize());
        outbox.append(earn(3));
        outbox.append(earn(4));
        assert.equals('1,2,4', outbox.peekBatch().map((r) => r.seq).join(','));
        assert.equals(3, outbox.peekBatch()[2].merged?.fromSeq);
    });

    suite.test('單機（沒上傳過）：序列化欄位與合併行為同以前', () => {
        const outbox = new CommandOutbox({ compactThreshold: 1 });
        outbox.append(earn(1));
        outbox.append(earn(2));
        assert.equals('v,ackedSeq,records', Object.keys(outbox.serialize()).join(','));
        assert.equals(1, outbox.size);
    });

    return suite;
}
