import { TestSuite, assert } from '../../../../tests/TestRunner';
import { parseSeasonPayrollConfig } from '../../../../assets/scripts/core/economy/SeasonPayrollRule';
import { data, generals, makeSession, PlayerSaveService, MemoryStorageAdapter } from './common';
export function createPoorShareSuite(): TestSuite {
    const suite = new TestSuite('清貧共苦效率係數存讀檔');
    suite.test('欠薪後練習打折，存讀檔後仍應打折', async () => {
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        const s = makeSession(store);
        await s.startNewGameWithStarters(5, generals, {});
        await s.advanceSeason();
        (s as any)._roster.replaceAll(s.roster.map((g: any) => ({ ...g, generalRank: 3 }))); // 等同升過官階的武將
        s.commitEconomySlice({ treasury: { gold: 0, grain: 0 }, personalGold: {} } as any);
        const cfg = parseSeasonPayrollConfig(data('season-payroll.provisional'))!;
        (s as any)._military = { ...(s as any)._military, food: 0 };
        console.log(JSON.stringify(await s.settleSeasonPayroll(cfg)).slice(0,900));
        const rep = await 0; const before = s.poorShareEffect.coefficient;
        assert.isTrue(before < 1, '前置：應進入清貧，實際 ' + before);
        await s.save();
        const t = makeSession(store); await t.load();
        assert.isTrue(t.payrollPayees.some((p) => p.arrears > 0), '欠薪帳應有存');
        assert.equals(before, t.poorShareEffect.coefficient, '讀檔前係數 ' + before + '，讀檔後 ' + t.poorShareEffect.coefficient + '（欠薪帳仍在）');
    });
    return suite;
}
