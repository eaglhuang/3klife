/**
 * CommandUploaderGameId.test.ts — 命令批次帶這局的遊戲編號（PROG-2-12727）
 * 有編號就放進請求的 gameId（請求欄位，不是存檔欄位）；沒有就不帶，舊伺服器照舊。
 */
import { TestSuite, assert } from './TestRunner';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { uploadOutbox } from '../assets/scripts/core/api/remote/CommandUploader';
import type { HttpTransport } from '../assets/scripts/core/api/remote/HttpTransport';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

const rec = (seq: number): CommandRecord => ({ seq, name: 'wallet.earn', args: {}, idemKey: `k-${seq}`, configVer: 'c', ruleVer: 1, clientTime: 0 });

function fakeTransport(sent: Array<Record<string, unknown>>): HttpTransport {
    return {
        post: async (_route: string, body: unknown) => {
            sent.push(body as Record<string, unknown>);
            return { kind: 'http', status: 200, body: { ok: true, ackSeq: 1, saveRev: 1 } };
        },
    } as unknown as HttpTransport;
}

export function createCommandUploaderGameIdSuite(): TestSuite {
    const suite = new TestSuite('CommandUploaderGameId (命令批次帶遊戲編號 PROG-2-12727)');

    suite.test('有遊戲編號：請求帶 gameId', async () => {
        const outbox = new CommandOutbox();
        outbox.append(rec(1));
        const sent: Array<Record<string, unknown>> = [];
        await uploadOutbox(outbox, fakeTransport(sent), 't', { baseRev: 0 }, { config: '' }, 'game-B');
        assert.equals('game-B', sent[0]?.gameId);
    });

    suite.test('沒有遊戲編號：請求不帶 gameId', async () => {
        const outbox = new CommandOutbox();
        outbox.append(rec(1));
        const sent: Array<Record<string, unknown>> = [];
        await uploadOutbox(outbox, fakeTransport(sent), 't', { baseRev: 0 }, { config: '' });
        assert.isFalse('gameId' in (sent[0] ?? {}));
    });

    return suite;
}
