/**
 * RetirementNextSingle.test.ts — 退役畫面「下一位」在只有一位可退役時的行為
 *
 * Unity 對照：像 EditMode 測試，假名冊當 mock，驗控制器狀態，不碰 cc 畫面。
 * 候選不足 2 人時，「下一位」不循環、不清掉已選的媒介與接收。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { RetirementFlowController } from '../assets/scripts/ui/core/RetirementFlowController';

function gen(id: string, age: number, extra: Record<string, unknown> = {}): GeneralConfig {
    return { id, name: id, age, ...extra } as unknown as GeneralConfig;
}

function flowWith(roster: GeneralConfig[]): RetirementFlowController {
    return new RetirementFlowController({
        roster: () => roster,
        retireGeneral: async () => undefined,
    });
}

export function createRetirementNextSingleSuite(): TestSuite {
    const suite = new TestSuite('RetirementNextSingle (只有一位可退役時下一位)');

    suite.test('只有一位可退役：selectNext 不清掉已選的媒介與接收', () => {
        const flow = flowWith([
            gen('elder', 70),
            gen('baby', 0),
            gen('heir', 20, { fatherId: 'elder' }),
        ]);
        flow.selectNextCatalystChild();
        flow.selectNextHeirChild();
        assert.equals('baby', flow.catalystChild?.id ?? '');
        assert.equals('heir', flow.heirChild?.id ?? '');

        flow.selectNext();

        assert.equals('elder', flow.selected?.id ?? '');
        assert.equals('baby', flow.catalystChild?.id ?? '');
        assert.equals('heir', flow.heirChild?.id ?? '');
    });

    suite.test('只有一位可退役：selectNext 不改變目標', () => {
        const flow = flowWith([gen('elder', 70), gen('baby', 0)]);
        flow.selectNext();
        flow.selectNext();
        assert.equals('elder', flow.selected?.id ?? '');
    });

    suite.test('兩位以上可退役：selectNext 仍會換到下一位並清掉媒介與接收', () => {
        const flow = flowWith([
            gen('elder1', 70),
            gen('elder2', 71),
            gen('baby', 0),
            gen('heir', 20, { fatherId: 'elder1' }),
        ]);
        flow.selectNextCatalystChild();
        flow.selectNextHeirChild();
        flow.selectNext();
        assert.equals('elder2', flow.selected?.id ?? '');
        assert.equals(null, flow.catalystChild);
        assert.equals(null, flow.heirChild);
    });

    return suite;
}
