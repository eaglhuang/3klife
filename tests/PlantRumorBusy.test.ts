/**
 * 放假消息「扣款中」防重：扣款還沒回來時再按同一家，不再扣第二次、不放第二筆；扣款結束（含扣不到）後可再試。
 */
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { normalizeWorldStageSave } from '../assets/scripts/core/systems/WorldStageDirector';
import { plantRumor, FALSE_INTEL_TUNING, type IntelShopPort } from '../assets/scripts/ui/coreux/IntelPurchaseModel';

const nations = createRivalWorld().nations;

function deferred(): { promise: Promise<boolean>; resolve: (ok: boolean) => void } {
    let resolve!: (ok: boolean) => void;
    const promise = new Promise<boolean>((r) => { resolve = r; });
    return { promise, resolve };
}

/** pay 用可控 Promise：每呼叫一次就記一筆，由測試決定何時回來 */
function rig() {
    const paid: number[] = [];
    const gates: Array<{ resolve: (ok: boolean) => void }> = [];
    const value: IntelShopPort = {
        tr: (_key, zhTW, ...args) => args.reduce((s, a, i) => s.replace(`{${i}}`, a), zhTW),
        bought: new Map(),
        silver: async () => 9999,
        pay: (amount) => {
            const gate = deferred();
            gates.push(gate);
            return gate.promise.then((ok) => { if (ok) paid.push(amount); return ok; });
        },
        save: () => normalizeWorldStageSave(undefined),
        nextSeason: () => 5,
        locale: () => 'zh-TW',
        falseIntel: { unlocks: () => ['false_intel_channel'], planted: new Map(), random: () => 0 },
    };
    return { value, paid, gates };
}

export function createPlantRumorBusySuite(): TestSuite {
    const suite = new TestSuite('PlantRumorBusy（假消息扣款中防重）');

    suite.test('扣款還沒回來時再按同一家：只扣一次、只放一筆、第二次回 unavailable', async () => {
        const r = rig();
        const first = plantRumor(r.value, nations, 'wu');
        const second = plantRumor(r.value, nations, 'wu');
        const payCalls = r.gates.length;
        // 先全部放行，避免修前版本卡住；斷言在後面
        for (const g of r.gates) g.resolve(true);
        const [a, b] = await Promise.all([first, second]);
        assert.equals(1, payCalls, '扣款中再按同一家，又去扣了一次');
        assert.equals('ok', a, '第一次應成功');
        assert.equals('unavailable', b, '第二次應回 unavailable');
        assert.equals(String(FALSE_INTEL_TUNING.cost), r.paid.join(), '只應扣一次');
        assert.equals(1, r.value.falseIntel!.planted.size, '只應放一筆');
    });

    suite.test('第一次扣款失敗（no_silver）結束後可再試', async () => {
        const r = rig();
        const first = plantRumor(r.value, nations, 'wu');
        r.gates[0].resolve(false);
        assert.equals('no_silver', await first);
        const again = plantRumor(r.value, nations, 'wu');
        assert.equals(2, r.gates.length, '扣款失敗後再試應該要再扣一次');
        r.gates[1].resolve(true);
        assert.equals('ok', await again);
        assert.equals(String(FALSE_INTEL_TUNING.cost), r.paid.join());
        assert.equals(1, r.value.falseIntel!.planted.size);
    });

    return suite;
}
