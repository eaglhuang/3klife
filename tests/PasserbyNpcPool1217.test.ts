/**
 * PasserbyNpcPool1217.test.ts — 大街路人打招呼改讀 npc-pool-1217（PM 12/17：②大街路人打招呼）
 */
import { assert, TestSuite } from './TestRunner';
import { PasserbyLineService, passerbyLine1217Path } from '../assets/scripts/core/dialogue/PasserbyLineService';

function makeService(files: Record<string, unknown>, locale: string) {
    const loads: string[] = [];
    const service = new PasserbyLineService({
        loader: {
            async load(p: string) { loads.push(p); return Object.prototype.hasOwnProperty.call(files, p) ? files[p] : null; },
            release() { /* noop */ },
        },
        locale: () => locale,
        random: () => 0,
    });
    service.open();
    return { service, loads };
}

export function createPasserbyNpcPool1217Suite(): TestSuite {
    const suite = new TestSuite('PasserbyNpcPool1217（大街路人打招呼讀 1217 池）');
    const pool = {
        job: 'street_vendor',
        lines: { calm: { normal: { greet: ['來買啊！', '新鮮的！'], idle: ['天氣真好。'], farewell: ['慢走。'] } } },
    };
    suite.test('繁中：先讀 npc-pool-1217，取 lines 裡的招呼句', async () => {
        const { service, loads } = makeService({ [passerbyLine1217Path('street_vendor')]: pool }, 'zh-TW');
        const text = await service.line({ id: 'p1', occupation: 'street_vendor', seed: 0 }, 'greet', 'normal');
        assert.equals(text ?? '', '來買啊！', '招呼句');
        assert.equals(loads[0], passerbyLine1217Path('street_vendor'), '先讀 1217');
    });
    suite.test('1217 檔缺時退回舊的 npc-pool', async () => {
        const old = { calm: { normal: { greet: ['舊的招呼'], idle: ['舊閒話'], farewell: ['舊告別'] } } };
        const { service } = makeService({ 'data/dialogue/npc-pool/zh-TW/street_vendor': old }, 'zh-TW');
        const text = await service.line({ id: 'p2', occupation: 'street_vendor', seed: 0 }, 'greet', 'normal');
        assert.equals(text ?? '', '舊的招呼', '退回舊池');
    });
    suite.test('非繁中不讀 1217 檔', async () => {
        const { service, loads } = makeService({ [passerbyLine1217Path('street_vendor')]: pool }, 'en');
        await service.line({ id: 'p3', occupation: 'street_vendor', seed: 0 }, 'greet', 'normal');
        assert.isTrue(!loads.includes(passerbyLine1217Path('street_vendor')), '非繁中不讀 1217');
    });
    return suite;
}
