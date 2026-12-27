/**
 * LordContract.test.ts — 諸侯決策層接口：假資料對得上型別欄位、命令只挑可選清單、個性檔十一軸齊全
 */
import { assert, TestSuite } from './TestRunner';
import rules from '../assets/resources/data/lord-brain.v1.json';
import sample from '../assets/resources/data/lord-brain-sample.v1.json';
import personality from '../assets/resources/data/world-stage/lord-personality.json';
import { LORD_PERSONALITY_KEYS, LORD_SHEET_VERSION, LORD_STRENGTH_KEYS } from '../assets/scripts/shared/lords/LordSituation';
import { LORD_MAX_ORDERS, LORD_ORDER_KINDS, LORD_POLICIES, LORD_REASONS } from '../assets/scripts/shared/lords/LordOrders';

const has = (list: readonly string[], v: string): boolean => list.indexOf(v) >= 0;

export function createLordContractSuite(): TestSuite {
    const suite = new TestSuite('LordContract（諸侯決策層接口）');

    suite.test('假局勢單欄位齊全', () => {
        const s = sample.situation;
        assert.equals(LORD_SHEET_VERSION, s.version);
        assert.equals([...LORD_PERSONALITY_KEYS].sort().join(), Object.keys(s.personality).sort().join());
        assert.equals([...LORD_STRENGTH_KEYS].sort().join(), Object.keys(s.strength).sort().join());
        for (const o of s.options) assert.isTrue(has(LORD_ORDER_KINDS, o.kind), o.kind);
    });

    suite.test('假命令單只挑可選清單：種類、目標、人、用量都對得上', () => {
        const { situation, orders } = sample;
        assert.equals(situation.lordId, orders.lordId);
        assert.equals(situation.season, orders.season);
        assert.isTrue(has(LORD_POLICIES, orders.policy));
        assert.isTrue(orders.orders.length <= LORD_MAX_ORDERS);
        assert.equals(LORD_MAX_ORDERS, rules.maxOrders);
        for (const order of orders.orders) {
            const option = situation.options.find((o) => o.optionId === order.optionId) as
                { kind: string; officerIds: string[]; targetLordId?: string; targetCityId?: string; warId?: string; maxAmount?: number } | undefined;
            assert.isTrue(!!option, order.optionId);
            const o = order as { warId?: string; officerId?: string; targetLordId?: string; targetCityId?: string; amount?: number; kind: string; reason: string };
            assert.equals(option!.kind, o.kind);
            assert.isTrue(has(LORD_REASONS, o.reason), o.reason);
            assert.isTrue(!o.officerId || has(option!.officerIds, o.officerId), order.optionId);
            assert.isTrue(o.targetLordId === option!.targetLordId && o.targetCityId === option!.targetCityId, order.optionId);
            assert.isTrue(o.warId === option!.warId, order.optionId);
            assert.isTrue(o.amount === undefined || o.amount <= (option!.maxAmount ?? 0), order.optionId);
        }
    });

    suite.test('個性檔：每一家十一軸都有、0～100；門檻分級切點遞增', () => {
        const lords = { ...personality.nations, ...personality.extraLords } as unknown as Record<string, { personality: Record<string, number> }>;
        assert.equals([...LORD_PERSONALITY_KEYS].join(), personality.axes.join());
        for (const id of Object.keys(lords)) {
            for (const key of LORD_PERSONALITY_KEYS) {
                const v = lords[id].personality[key];
                assert.isTrue(typeof v === 'number' && v >= 0 && v <= 100, `${id}.${key}`);
            }
        }
        for (const [key, cuts] of Object.entries(rules.gradeCuts)) {
            assert.equals(4, cuts.length);
            assert.isTrue(cuts.every((c, i) => i === 0 || c > cuts[i - 1]), key);
        }
    });

    return suite;
}
