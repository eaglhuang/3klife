// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §4；伺服器API端點與命令封包規格書 (doc_spec_1614)；PROG-2-12501
/**
 * CommandUploader — 把 CommandOutbox 的待送 B 級命令紀錄送到 `POST /api/v1/commands`。
 * - 照回應的 ackSeq 清掉已被伺服器確認的紀錄（被調整的紀錄伺服器也已確認收下）。
 * - baseRev 要等於伺服器的存檔版本；不符（E102 REV_CONFLICT）時先 `save/pull` 取版本再送一次。
 * - 連不上或被拒：紀錄留在 outbox，下次再送（離線可玩）。
 */
import { API_PROTOCOL_VERSION } from '../../../shared/api/ApiProtocol';
import { API_ERRORS } from '../../../shared/api/ApiErrors';
import type { CommandAdjustment, CommandBatchRequest, ContentVersions } from '../../../shared/api/ServerProtocol';
import type { CommandOutbox } from '../outbox/CommandOutbox';
import type { HttpTransport } from './HttpTransport';

export const COMMANDS_ROUTE = '/api/v1/commands';
export const SAVE_PULL_ROUTE = '/api/v1/save/pull';

export type UploadResult =
    | { kind: 'idle' }
    | { kind: 'ok'; acked: number; adjusted: CommandAdjustment[]; saveRev: number }
    | { kind: 'offline' }
    | { kind: 'rejected'; errorCode?: string };

/** 上傳要記住的狀態：伺服器存檔版本（null＝還不知道，先 save/pull） */
export interface UploadState {
    baseRev: number | null;
}

let reqCounter = 0;
function reqId(prefix: string): string {
    reqCounter += 1;
    return `${prefix}_${Date.now().toString(36)}_${reqCounter}`;
}

/** save/pull 取伺服器存檔版本；失敗回 null */
export async function pullSaveRev(transport: HttpTransport, token: string): Promise<number | null> {
    const res = await transport.post(SAVE_PULL_ROUTE, { v: API_PROTOCOL_VERSION, reqId: reqId('pull'), sinceRev: 0 }, token);
    if (res.kind !== 'http' || res.status !== 200) return null;
    const b = res.body as { ok?: unknown; result?: { saveRev?: unknown }; saveRev?: unknown } | null;
    if (!b || b.ok !== true) return null;
    const rev = b.result?.saveRev ?? b.saveRev;
    return typeof rev === 'number' && Number.isInteger(rev) ? rev : null;
}

export async function uploadOutbox(
    outbox: CommandOutbox,
    transport: HttpTransport,
    token: string,
    state: UploadState,
    have: ContentVersions,
): Promise<UploadResult> {
    const batch = outbox.peekBatch();
    if (batch.length === 0) return { kind: 'idle' };
    // 序號可能有缺（合併、舊存檔），原序號不重編（本機種子綁序號）；附上前一筆序號讓伺服器驗佇列沒漏
    const commands = batch.map((r, i) => ({ ...r, prevSeq: i > 0 ? batch[i - 1].seq : outbox.ackedSeq }));
    outbox.markSent(batch[batch.length - 1].seq);
    for (let attempt = 0; attempt < 2; attempt++) {
        if (state.baseRev === null) {
            const rev = await pullSaveRev(transport, token);
            if (rev === null) return { kind: 'offline' };
            state.baseRev = rev;
        }
        const body: CommandBatchRequest = {
            v: API_PROTOCOL_VERSION, reqId: reqId('cmds'), baseRev: state.baseRev, fromSeq: batch[0].seq, commands, have,
        };
        const res = await transport.post(COMMANDS_ROUTE, body, token);
        if (res.kind === 'network') return { kind: 'offline' };
        const b = res.body as { ok?: unknown; errorCode?: unknown; ackSeq?: unknown; adjusted?: unknown; saveRev?: unknown } | null;
        if (b && b.ok === true && typeof b.ackSeq === 'number') {
            const acked = outbox.ack(b.ackSeq);
            if (typeof b.saveRev === 'number') state.baseRev = b.saveRev;
            return { kind: 'ok', acked, adjusted: Array.isArray(b.adjusted) ? b.adjusted as CommandAdjustment[] : [], saveRev: state.baseRev ?? 0 };
        }
        const code = typeof b?.errorCode === 'string' ? b.errorCode : undefined;
        if (code === API_ERRORS.REV_CONFLICT.code && attempt === 0) {
            state.baseRev = null;
            continue;
        }
        return { kind: 'rejected', ...(code ? { errorCode: code } : {}) };
    }
    return { kind: 'rejected' };
}
