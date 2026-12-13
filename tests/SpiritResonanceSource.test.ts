import {
    createEmptySpiritResonanceLedger,
    loadSpiritResonanceConfig,
    settleResonanceForUltimate,
} from '../assets/scripts/core/systems/SpiritResonanceSource';
import { TestSuite, assert } from './TestRunner';

export function createSpiritResonanceSourceSuite(): TestSuite {
    const suite = new TestSuite('SpiritResonanceSource (共鳴率來源白名單 PROG-2-10458)');

    suite.test('R1-G：抽卡類終極覺醒 +20，同一世只算一次（冪等）', () => {
        const first = settleResonanceForUltimate(createEmptySpiritResonanceLedger(), {
            generalId: 'zhaoyun', incarnation: 1, acquireOrigin: 'gacha',
        });
        assert.equals(first.ledger.rates.zhaoyun, 20);
        assert.equals(first.grants[0].sourceId, 'R1-G');
        assert.equals(first.grants[0].granted, 20);

        const again = settleResonanceForUltimate(first.ledger, {
            generalId: 'zhaoyun', incarnation: 1, acquireOrigin: 'gacha',
        });
        assert.equals(again.ledger.rates.zhaoyun, 20, '同世重送不重複加');
        assert.equals(again.grants.length, 0);
        assert.equals(again.skipped[0].reason, 'ALREADY_SETTLED');
    });

    suite.test('R1-C：招降類 +10；reborn 沿用原本來源類型', () => {
        const capture = settleResonanceForUltimate(createEmptySpiritResonanceLedger(), {
            generalId: 'liubei', incarnation: 1, acquireOrigin: 'capture',
        });
        assert.equals(capture.ledger.rates.liubei, 10);
        assert.equals(capture.grants[0].sourceId, 'R1-C');

        const reborn = settleResonanceForUltimate(createEmptySpiritResonanceLedger(), {
            generalId: 'liubei', incarnation: 2, acquireOrigin: 'reborn', originalOrigin: 'capture',
        });
        assert.equals(reborn.ledger.rates.liubei, 10, 'reborn 以原本招降類計');

        const rebornNoOrigin = settleResonanceForUltimate(createEmptySpiritResonanceLedger(), {
            generalId: 'liubei', incarnation: 3, acquireOrigin: 'reborn',
        });
        assert.equals(rebornNoOrigin.ledger.rates.liubei, undefined);
        assert.equals(rebornNoOrigin.skipped[0].reason, 'NO_SOURCE');
    });

    suite.test('born／event／story／activity 等不在白名單，增量 0 且不記冪等鍵', () => {
        for (const origin of ['born', 'event', 'story', 'activity'] as const) {
            const res = settleResonanceForUltimate(createEmptySpiritResonanceLedger(), {
                generalId: 'x', incarnation: 1, acquireOrigin: origin,
            });
            assert.equals(res.ledger.rates.x, undefined, origin);
            assert.equals(res.ledger.settledKeys.length, 0, origin);
        }
    });

    suite.test('上限 100，溢出捨棄；里程碑依跨越計算', () => {
        const base = { rates: { a: 85 }, settledKeys: [], mentorGainByLife: {} };
        const res = settleResonanceForUltimate(base, { generalId: 'a', incarnation: 1, acquireOrigin: 'gacha' });
        assert.equals(res.ledger.rates.a, 100);
        assert.equals(res.grants[0].granted, 15, '溢出 5 點捨棄');
        assert.equals(res.grants[0].crossedMilestones.join(','), '100');

        const mid = settleResonanceForUltimate(
            { rates: { b: 15 }, settledKeys: [], mentorGainByLife: {} },
            { generalId: 'b', incarnation: 1, acquireOrigin: 'gacha' },
        );
        assert.equals(mid.ledger.rates.b, 35);
        assert.equals(mid.grants[0].crossedMilestones.join(','), '20');
    });

    suite.test('R2：學生終極覺醒時傳承師 +2，每傳承師每一世上限 +4', () => {
        let ledger = createEmptySpiritResonanceLedger();
        const students = ['s1', 's2', 's3'];
        const results = students.map(id => {
            const r = settleResonanceForUltimate(ledger, {
                generalId: id, incarnation: 1, acquireOrigin: 'born',
                mentor: { generalId: 'mentor', incarnation: 1 },
            });
            ledger = r.ledger;
            return r;
        });
        assert.equals(results[0].ledger.rates.mentor, 2);
        assert.equals(results[1].ledger.rates.mentor, 4);
        assert.equals(results[2].ledger.rates.mentor, 4, '第三位學生超過每世上限，不加');
        assert.equals(results[2].skipped.find(x => x.sourceId === 'R2')?.reason, 'MENTOR_LIFE_CAP');
        assert.equals(ledger.mentorGainByLife['mentor#1'], 4);
    });

    suite.test('R2 上限以傳承師世次分開計；同學生重送冪等', () => {
        let ledger = createEmptySpiritResonanceLedger();
        for (const id of ['s1', 's2']) {
            ledger = settleResonanceForUltimate(ledger, {
                generalId: id, incarnation: 1, acquireOrigin: 'born',
                mentor: { generalId: 'mentor', incarnation: 1 },
            }).ledger;
        }
        const dup = settleResonanceForUltimate(ledger, {
            generalId: 's1', incarnation: 1, acquireOrigin: 'born',
            mentor: { generalId: 'mentor', incarnation: 1 },
        });
        assert.equals(dup.ledger.rates.mentor, 4, '同學生重送不重複加');
        assert.equals(dup.skipped.find(x => x.sourceId === 'R2')?.reason, 'ALREADY_SETTLED');

        const nextLife = settleResonanceForUltimate(ledger, {
            generalId: 's3', incarnation: 1, acquireOrigin: 'born',
            mentor: { generalId: 'mentor', incarnation: 2 },
        });
        assert.equals(nextLife.ledger.rates.mentor, 6, '傳承師新一世重新計上限');
    });

    suite.test('結算不修改傳入 ledger（純函式）', () => {
        const before = createEmptySpiritResonanceLedger();
        settleResonanceForUltimate(before, { generalId: 'z', incarnation: 1, acquireOrigin: 'gacha' });
        assert.equals(before.rates.z, undefined);
        assert.equals(before.settledKeys.length, 0);
    });

    suite.test('資料 JSON 缺欄位 fail-fast', () => {
        let threw = false;
        try {
            loadSpiritResonanceConfig({ sources: [{ id: 'R2', enabled: true, gain: 2 }], rateCap: 100, milestones: [] });
        } catch {
            threw = true;
        }
        assert.isTrue(threw, 'R2 缺 capPerIncarnation 應拋錯');
    });

    return suite;
}
