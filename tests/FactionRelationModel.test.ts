/**
 * FactionRelationModel 單元測試（包 23 M2，P23-F01，PROG-2-10618）
 *
 * 驗證：四軸上下限、累積與實際變化量、衰減單調與不越過基準、互動表、歷史重播。
 * 不測平衡數值；係數為 provisional。
 */
import { assert, TestSuite } from './TestRunner';
import {
    FACTION_AXIS_RULES,
    FACTION_INTERACTION_EFFECTS,
    applyAttitudeDelta,
    applyInteraction,
    clampAxis,
    createNeutralAttitude,
    decayAttitude,
    replayFactionHistory,
} from '../assets/scripts/core/faction/FactionRelationModel';
import { FACTION_ATTITUDE_AXES, type FactionAttitude } from '../assets/scripts/core/shared-base/SharedBaseTypes';

export function createFactionRelationModelSuite(): TestSuite {
    const suite = new TestSuite('FactionRelationModel (勢力關係四軸 PROG-2-10618)');

    suite.test('軸清單為四軸且每軸都有規則（表驅動，M2 不含野心軸）', () => {
        assert.equals(4, FACTION_ATTITUDE_AXES.length);
        assert.equals('affinity,hostility,gratitude,suspicion', FACTION_ATTITUDE_AXES.join(','));
        for (const axis of FACTION_ATTITUDE_AXES) {
            const rule = FACTION_AXIS_RULES[axis];
            assert.isTrue(rule.min <= rule.baseline && rule.baseline <= rule.max, `${axis} 基準值超出上下限`);
            assert.isTrue(rule.decayPerSeason >= 0 && rule.decayPerSeason <= 1, `${axis} 衰減比例越界`);
            assert.equals(true, rule.provisional);
        }
    });

    suite.test('中性態度：每軸為基準值', () => {
        const a = createNeutralAttitude();
        for (const axis of FACTION_ATTITUDE_AXES) {
            assert.equals(FACTION_AXIS_RULES[axis].baseline, a[axis]);
        }
    });

    suite.test('上下限 clamp：好感 -100～100；其餘三軸 0～100；非有限數回基準', () => {
        assert.equals(100, clampAxis('affinity', 150));
        assert.equals(-100, clampAxis('affinity', -999));
        assert.equals(0, clampAxis('hostility', -5));
        assert.equals(100, clampAxis('gratitude', 101));
        assert.equals(0, clampAxis('suspicion', Number.NaN));
    });

    suite.test('累積：delta 疊加；越界時 changes 只回實際變化量', () => {
        const base = { ...createNeutralAttitude(), hostility: 95 } as FactionAttitude;
        const r = applyAttitudeDelta(base, 'hostility', 10);
        assert.equals(100, r.attitude.hostility);
        assert.equals(1, r.changes.length);
        assert.equals(5, r.changes[0].delta);

        const full = applyAttitudeDelta(r.attitude, 'hostility', 20);
        assert.equals(100, full.attitude.hostility);
        assert.equals(0, full.changes.length);
    });

    suite.test('不修改輸入態度（純函式）', () => {
        const base = createNeutralAttitude();
        const snapshot = JSON.stringify(base);
        applyAttitudeDelta(base, 'affinity', 30);
        applyInteraction(base, 'attack');
        decayAttitude(base, 3);
        replayFactionHistory([{ kind: 'aid', season: 1 }], 5, base);
        assert.equals(snapshot, JSON.stringify(base));
    });

    suite.test('衰減單調：距基準值只縮小、不越過基準、結果在上下限內', () => {
        const start = { affinity: -80, hostility: 90, gratitude: 60, suspicion: 40 } as FactionAttitude;
        let prev = start;
        for (let n = 1; n <= 30; n++) {
            const next = decayAttitude(start, n);
            for (const axis of FACTION_ATTITUDE_AXES) {
                const base = FACTION_AXIS_RULES[axis].baseline;
                const dPrev = Math.abs(prev[axis] - base);
                const dNext = Math.abs(next[axis] - base);
                assert.isTrue(dNext <= dPrev + 1e-9, `${axis} 第 ${n} 季距離增加`);
                assert.isTrue(Math.sign(next[axis] - base) * Math.sign(start[axis] - base) >= 0, `${axis} 越過基準`);
                assert.inRange(next[axis], FACTION_AXIS_RULES[axis].min, FACTION_AXIS_RULES[axis].max);
            }
            prev = next;
        }
    });

    suite.test('衰減：0 季不變；負季視為 0；長期趨近基準', () => {
        const a = { ...createNeutralAttitude(), hostility: 70 } as FactionAttitude;
        assert.equals(70, decayAttitude(a, 0).hostility);
        assert.equals(70, decayAttitude(a, -3).hostility);
        assert.isTrue(decayAttitude(a, 200).hostility < 0.01);
    });

    suite.test('互動表：attack 對好感與仇恨生效，猜忌不動', () => {
        const r = applyInteraction(createNeutralAttitude(), 'attack');
        const e = FACTION_INTERACTION_EFFECTS.attack;
        assert.equals(e.affinity, r.attitude.affinity);
        assert.equals(e.hostility, r.attitude.hostility);
        assert.equals(0, r.attitude.suspicion);
        assert.equals(2, r.changes.length);
    });

    suite.test('歷史重播：輸入順序不影響結果（依季序重播）', () => {
        const a = [
            { kind: 'aid' as const, season: 1 },
            { kind: 'insult' as const, season: 3 },
            { kind: 'gift' as const, season: 2 },
        ];
        const b = [a[2], a[0], a[1]];
        assert.equals(JSON.stringify(replayFactionHistory(a, 6)), JSON.stringify(replayFactionHistory(b, 6)));
    });

    suite.test('歷史重播：空歷史為中性；currentSeason 等於最後季不額外衰減', () => {
        const empty = replayFactionHistory([], 10);
        assert.equals(JSON.stringify(createNeutralAttitude()), JSON.stringify(empty));

        const hist = [{ kind: 'betrayal' as const, season: 4 }];
        const atSame = replayFactionHistory(hist, 4);
        const direct = applyInteraction(createNeutralAttitude(), 'betrayal').attitude;
        assert.equals(JSON.stringify(direct), JSON.stringify(atSame));
        const later = replayFactionHistory(hist, 8);
        assert.isTrue(later.suspicion < atSame.suspicion, '隔季後猜忌應衰減');
    });

    return suite;
}
