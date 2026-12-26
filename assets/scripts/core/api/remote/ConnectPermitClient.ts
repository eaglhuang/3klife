/**
 * ConnectPermitClient — 向伺服器取最新的離線許可（PROG-2-12704，離線防弊規格書第 19 章）。
 * 沒權杖、連不上、被拒、格式不對都回 false，ConnectGate 維持原許可。
 */
import { API_PROTOCOL_VERSION } from '../../../shared/api/ApiProtocol';
import { CONNECT_PERMIT_ROUTE } from '../../../shared/net/ConnectPermit';
import type { HttpTransport } from './HttpTransport';
import type { ConnectGate } from '../ConnectGate';

let reqCounter = 0;

export async function refreshConnectGate(gate: ConnectGate, transport: Pick<HttpTransport, 'post'>, auth: { accessToken(): Promise<string | null> }): Promise<boolean> {
    const token = await auth.accessToken();
    if (!token) return false;
    reqCounter += 1;
    const res = await transport.post(CONNECT_PERMIT_ROUTE, { v: API_PROTOCOL_VERSION, reqId: `permit_${reqCounter}` }, token);
    if (res.kind === 'network') return false;
    const body = res.body as { ok?: unknown; result?: unknown } | null;
    if (res.status !== 200 || !body || body.ok !== true) return false;
    return gate.update(body.result);
}
