/**
 * AcademyLineageSim.test.ts — 3 代傳承模擬的回歸檢查（真實 GameSession.graduateFromAcademy）。
 * 只檢查會破壞資料的問題：五維／心情／學識點爆掉、欄位遺失、世代表與出身不對、傳到的因子沒進子嗣、結業稱號沒寫進名冊。
 * 「父親有因子但一個都沒傳下來」只是過關率沒擲過，屬機率，不算錯。
 */
import { assert, TestSuite } from './TestRunner';
import { runLineage } from './AcademyLineageSim';

export function createAcademyLineageSimSuite(): TestSuite {
    const suite = new TestSuite('AcademyLineageSim (3 代傳承模擬)');

    suite.test('6 組種子各跑 3 代：沒有資料破壞類問題，世代只增不減，第 2 代起出身與承姓正確', async () => {
        for (let seed = 1; seed <= 6; seed++) {
            const r = await runLineage(seed);
            assert.equals(3, r.gens.length, `種子 ${seed} 應跑完 3 代`);
            for (const g of r.gens) {
                const real = g.problems.filter((p) => !p.startsWith('父親有因子但一個都沒傳下來'));
                assert.equals('', real.join('；'), `種子 ${seed} 第 ${g.gen} 代`);
            }
        }
    });

    return suite;
}
