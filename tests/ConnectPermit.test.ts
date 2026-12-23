/**
 * ConnectPermit／ConnectGate — 強制連線開關第 0 階段（離線防弊規格書第 19 章；PROG-2-12704）
 *
 * 鎖住：沒有許可＝可離線（試玩版不啟用）、四種範圍（全體、版本、系統、玩家）、多條取最嚴格、
 * 版本號只能變大（舊許可蓋不回）、部分系統要連線只擋列出的系統、壞資料不接受、同步時從伺服器更新。
 */
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_CONNECT_PERMIT, acceptConnectPermit, connectModeFor, normalizeConnectPermit, type ConnectPermit,
} from '../assets/scripts/shared/net/ConnectPermit';
import { ConnectGate } from '../assets/scripts/core/api/ConnectGate';
import { refreshConnectGate } from '../assets/scripts/core/api/remote/ConnectPermitClient';

const CTX = { system: 'box', version: '1.2.0', playerId: 'p1' };
const permit = (ver: number, rules: ConnectPermit['rules']): ConnectPermit => ({ ver, issuedAt: 1000 + ver, rules, sig: '' });

export function createConnectPermitSuite(): TestSuite {
    const suite = new TestSuite('ConnectPermit (強制連線開關第 0 階段 PROG-2-12704)');

    suite.test('沒有許可（預設）＝可離線；簽章欄留空', () => {
        assert.equals('offline-ok', connectModeFor(DEFAULT_CONNECT_PERMIT, CTX));
        assert.equals('', DEFAULT_CONNECT_PERMIT.sig);
        assert.isTrue(!new ConnectGate().requiresConnection('box'));
    });

    suite.test('四種範圍各自生效：全體、版本、系統、玩家；不相符不套用', () => {
        assert.equals('online-only', connectModeFor(permit(1, [{ mode: 'online-only', scope: { kind: 'all' } }]), CTX));
        assert.equals('online-only', connectModeFor(permit(1, [{ mode: 'online-only', scope: { kind: 'version', version: '1.2.0' } }]), CTX));
        assert.equals('offline-ok', connectModeFor(permit(1, [{ mode: 'online-only', scope: { kind: 'version', version: '9.9.9' } }]), CTX));
        assert.equals('online-only', connectModeFor(permit(1, [{ mode: 'online-only', scope: { kind: 'system', system: 'box' } }]), CTX));
        assert.equals('offline-ok', connectModeFor(permit(1, [{ mode: 'online-only', scope: { kind: 'system', system: 'shop' } }]), CTX));
        assert.equals('online-only', connectModeFor(permit(1, [{ mode: 'online-only', scope: { kind: 'player', playerId: 'p1' } }]), CTX));
        assert.equals('offline-ok', connectModeFor(permit(1, [{ mode: 'online-only', scope: { kind: 'player', playerId: 'p2' } }]), CTX));
    });

    suite.test('多條同時成立取最嚴格；「部分系統要連線」只擋列出的系統', () => {
        const p = permit(1, [
            { mode: 'partial', scope: { kind: 'all' }, systems: ['box', 'gacha'] },
            { mode: 'offline-ok', scope: { kind: 'player', playerId: 'p1' } },
        ]);
        assert.equals('online-only', connectModeFor(p, CTX), 'box 在名單內：要連線');
        assert.equals('offline-ok', connectModeFor(p, { ...CTX, system: 'academy' }), '學府不在名單：可離線');
        const both = permit(2, [...p.rules, { mode: 'online-only', scope: { kind: 'player', playerId: 'p1' } }]);
        assert.equals('online-only', connectModeFor(both, { ...CTX, system: 'academy' }), '玩家單獨強制：全部要連線');
    });

    suite.test('版本號只能變大：舊許可蓋不回；同版本也不換', () => {
        const v5 = permit(5, [{ mode: 'online-only', scope: { kind: 'all' } }]);
        const v3 = permit(3, []);
        assert.equals(5, acceptConnectPermit(v5, v3).ver);
        assert.equals(5, acceptConnectPermit(v5, permit(5, [])).ver);
        assert.equals(6, acceptConnectPermit(v5, permit(6, [])).ver);
        const gate = new ConnectGate();
        assert.isTrue(gate.update(v5));
        assert.isTrue(!gate.update(v3));
        assert.isTrue(gate.requiresConnection('academy'));
    });

    suite.test('壞資料不接受：模式、範圍、版本號不合法時維持原許可', () => {
        assert.equals(null, normalizeConnectPermit({ ver: 'x', rules: [] }));
        assert.equals(null, normalizeConnectPermit({ ver: 2, issuedAt: 1, rules: [{ mode: 'nope', scope: { kind: 'all' } }], sig: '' }));
        assert.equals(null, normalizeConnectPermit({ ver: 2, issuedAt: 1, rules: [{ mode: 'online-only', scope: { kind: 'planet' } }], sig: '' }));
        const gate = new ConnectGate();
        assert.isTrue(!gate.update({ junk: true }));
        assert.equals(0, gate.permit.ver);
    });

    suite.test('同步時從伺服器更新；沒權杖、連不上、被拒都維持原許可', async () => {
        const gate = new ConnectGate();
        const reply = (body: unknown) => ({ post: async () => ({ kind: 'ok' as const, status: 200, body }) });
        const auth = { accessToken: async () => 'tok' };
        assert.isTrue(await refreshConnectGate(gate, reply({ ok: true, result: permit(3, [{ mode: 'online-only', scope: { kind: 'system', system: 'box' } }]) }) as never, auth));
        assert.isTrue(gate.requiresConnection('box'));
        assert.isTrue(!(await refreshConnectGate(gate, reply({ ok: false, errorCode: 'E104' }) as never, auth)));
        assert.isTrue(!(await refreshConnectGate(gate, { post: async () => ({ kind: 'network' as const }) } as never, auth)));
        assert.isTrue(!(await refreshConnectGate(gate, reply({ ok: true, result: permit(3, []) }) as never, { accessToken: async () => null })));
        assert.equals(3, gate.permit.ver);
    });

    return suite;
}
