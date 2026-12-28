/**
 * KaimengChargeSave.test.ts — 任一筆寫檔都當「就在這裡被關掉」：不可只有扣款或只有效果。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { allOrNothing, rig, tick } from './SaveHoldRig';

export function createKaimengChargeSaveSuite(): TestSuite {
    const suite = new TestSuite('KaimengChargeSave');

    suite.test('啟蒙費：壓住涵蓋扣款到寫紀錄，放行後才確認存檔', () => {
        const k = fs.readFileSync('assets/scripts/ui/core/KaimengFlowController.ts', 'utf8');
        const hold = k.indexOf('this._deps.holdActionSaves?.()');
        const pay = k.indexOf('this._deps.payFee(fee)');
        const release = k.indexOf('await release?.();');
        assert.isTrue(hold > 0 && hold < pay && pay < release && release < k.indexOf('await this._deps.persist();', release));
        assert.isTrue(/holdActionSaves: \(\) => services\(\)\.session\.holdActionSaves\(\),\s+payFee/.test(fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8')));
    });

    suite.test('銀兩扣款走指令（要等），再做效果：同一筆', async () => {
        const t = await rig();
        const release = t.hold();
        t.session.silverLedger.spendSilver(100);
        await tick();
        await t.effect();
        await release();
        allOrNothing(t.written, t.before, t.point());
    });

    return suite;
}
