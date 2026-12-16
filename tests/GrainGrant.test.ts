// @spec-source → 開局出身選擇規格書（doc_spec_1351）ORG-1 開局小禮物；PROG-2-11356 糧草入帳缺口
/**
 * GrainGrant.test.ts — grain.grant 入帳命令（糧草 = 府庫軍糧，夾在上限內）。
 *
 * 鎖住：正常入帳回傳 granted／value 並帶 /military/food 的 delta；超過上限只入到上限、餘量記 lost 且不折金；
 * 數量不是正整數或 reason 空字串回 E001（INVALID_SCHEMA）且不動；宿主未綁定回 E104（MAINTENANCE）；
 * grain.grant 必須在 API_COMMANDS 登記為 cmd（會改狀態、需 idemKey）。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerGrainCommands, type GrainHost } from '../assets/scripts/core/api/localserver/GrainCommands';
import { API_COMMANDS, type GrainGrantResult } from '../assets/scripts/shared/api/ApiCommands';
import { isApiFail, type ApiResult } from '../assets/scripts/shared/api/ApiProtocol';

/** 模擬府庫軍糧：與 GameSession.creditMilitaryFood 同規則（夾在 0～上限） */
class FakeGrainHost implements GrainHost {
    public constructor(public food: number, public readonly cap: number) {}
    public creditMilitaryFood(amount: number): { applied: number; value: number } {
        const before = this.food;
        this.food = Math.max(0, Math.min(this.cap, before + Math.trunc(amount)));
        return { applied: this.food - before, value: this.food };
    }
}

function makeServer(host: GrainHost | null): LocalApiAdapter {
    const server = new LocalApiAdapter({ now: () => 1_000 });
    registerGrainCommands(server, () => host);
    return server;
}

export function createGrainGrantSuite(): TestSuite {
    const suite = new TestSuite('GrainGrant (糧草入帳 grain.grant PROG-2-11356)');

    suite.test('正常入帳：加到府庫軍糧，回傳 granted／lost=0／value，delta 寫 /military/food', async () => {
        const host = new FakeGrainHost(100, 1000);
        const res: ApiResult<GrainGrantResult> = await makeServer(host).cmd<GrainGrantResult>('grain.grant', { amount: 80, reason: 'origin-gift' });
        assert.isTrue(!isApiFail(res));
        if (isApiFail(res)) return;
        assert.equals(180, host.food);
        assert.equals(80, res.result.granted);
        assert.equals(0, res.result.lost);
        assert.equals(180, res.result.value);
        assert.equals('/military/food', res.delta?.[0]?.path ?? '');
        assert.equals(180, res.delta?.[0]?.value ?? -1);
    });

    suite.test('超過糧草上限：只入到上限，餘量記 lost，不折金（無其他錢包變動）', async () => {
        const host = new FakeGrainHost(950, 1000);
        const res = await makeServer(host).cmd<GrainGrantResult>('grain.grant', { amount: 200, reason: 'origin-gift' });
        assert.isTrue(!isApiFail(res));
        if (isApiFail(res)) return;
        assert.equals(1000, host.food);
        assert.equals(50, res.result.granted);
        assert.equals(150, res.result.lost);
        assert.equals(1000, res.result.value);
    });

    suite.test('數量不是正整數或 reason 空字串：回 INVALID_SCHEMA，糧草不動', async () => {
        const host = new FakeGrainHost(100, 1000);
        const server = makeServer(host);
        for (const args of [{ amount: 0, reason: 'x' }, { amount: -5, reason: 'x' }, { amount: 1.5, reason: 'x' }, { amount: '80', reason: 'x' }, { amount: 10, reason: '' }]) {
            const res = await server.cmd('grain.grant', args);
            assert.isTrue(isApiFail(res));
            if (isApiFail(res)) assert.equals('E001', res.errorCode);
        }
        assert.equals(100, host.food);
    });

    suite.test('宿主未綁定：回 MAINTENANCE，不入帳', async () => {
        const res = await makeServer(null).cmd('grain.grant', { amount: 10, reason: 'origin-gift' });
        assert.isTrue(isApiFail(res));
        if (isApiFail(res)) assert.equals('E104', res.errorCode);
    });

    suite.test('grain.grant 登記為 cmd（改狀態、無 revGuard），與 item.consume 同類', () => {
        assert.equals('cmd', API_COMMANDS['grain.grant'].kind);
        assert.isTrue(!API_COMMANDS['grain.grant'].revGuard);
        assert.equals(API_COMMANDS['item.consume'].kind, API_COMMANDS['grain.grant'].kind);
    });

    return suite;
}
