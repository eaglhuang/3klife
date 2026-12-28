import { TestSuite, assert } from './TestRunner';
import type { WorldEventInput } from '../assets/scripts/core/systems/RivalWorldEvents';
import { applyFalseIntel, plantFalseIntel, FALSE_INTEL_CHANNEL_ID } from '../assets/scripts/core/systems/FalseIntelService';

const base = { nationId: 'a', season: 2, unlocks: [FALSE_INTEL_CHANNEL_ID], nations: [{ id: 'a' }, { id: 'b', fallen: true }], rng: () => 0.4 };
const on = { enabled: true, believeChance: 0.5 }; // 測試用假值
const ev = (nationId: string, kind: string, targetNationId: string, season = 2) => ({ nationId, kind, targetNationId, season }) as unknown as WorldEventInput;

export function createFalseIntelServiceSuite(): TestSuite {
    const suite = new TestSuite('FalseIntelService (假情報)');
    const reason = (r: ReturnType<typeof plantFalseIntel>) => (r.ok ? 'ok' : r.reason);

    suite.test('預設關閉、待裁數值不生效、不抽亂數', () => {
        const rng = () => { throw new Error('不該抽'); };
        assert.equals(reason(plantFalseIntel({ ...base, rng })), 'DISABLED');
        assert.equals(reason(plantFalseIntel({ ...base, rng, config: { enabled: true, believeChance: null } })), 'DISABLED');
    });

    suite.test('需暗線與存活的他國', () => {
        assert.equals(reason(plantFalseIntel({ ...base, config: on, unlocks: [] })), 'NO_CHANNEL');
        assert.equals(reason(plantFalseIntel({ ...base, config: on, nationId: 'b' })), 'UNKNOWN_NATION');
    });

    suite.test('信了只濾掉該國該季對玩家的敵對事件', () => {
        const events = [ev('a', 'war', 'player'), ev('a', 'gift', 'player'), ev('a', 'war', 'c'), ev('c', 'war', 'player'), ev('a', 'war', 'player', 3)];
        const out = applyFalseIntel(events, plantFalseIntel({ ...base, config: on }));
        assert.equals(out.length, 4);
        assert.equals(events.length, 5);
        assert.equals(out.indexOf(events[0]), -1);
    });

    suite.test('識破則照常', () => {
        const events = [ev('a', 'war', 'player')];
        assert.equals(applyFalseIntel(events, plantFalseIntel({ ...base, config: on, rng: () => 0.9 })).length, 1);
    });

    return suite;
}
