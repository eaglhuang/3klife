/**
 * RomanceMinAge18.test.ts — 提親、婚配、愛慕書信統一滿 18（ADULT_ONLY_AGE）。
 * 每個入口各測 17 歲、18 歲、年齡不明：17 與年齡不明不可進婚戀路，18 可。
 * 未滿 18 或年齡不明只走友情（生活圈落點退回友情）。
 */
import { ADULT_ONLY_AGE, isAdultAge } from '../assets/scripts/shared/rules/AgeGate';
import { isLineBlockedFor, setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
import { DEFAULT_THROW_CONFIG as THROW, classifyPersonZone } from '../assets/scripts/core/life/throw/LifeThrow';
import { BOND_STAGES_CONFIG, evaluateBondStage, type BondStageFacts } from '../assets/scripts/core/life/LifeBondStages';
import { becomeConfidants, LIFE_BONDS_CONFIG, marryConfidants, type LifeBondPerson } from '../assets/scripts/core/life/LifeBonds';
import {
    DUO100_ROMANCE_MIN_AGE, pickDuo100, type Duo100Item, type Duo100PairFacts, type Duo100Person,
} from '../assets/scripts/core/life/LifeDuo100';
import { assert, TestSuite } from './TestRunner';

/** 17 未成年、18 成年、undefined 年齡不明 */
const AGES: ReadonlyArray<readonly [string, number | undefined, boolean]> = [
    ['17 歲', 17, false],
    ['18 歲', 18, true],
    ['年齡不明', undefined, false],
];

const zoneId = (rule: string): string => {
    const z = THROW.zones.find((x) => x.rule === rule);
    if (!z) throw new Error(`no zone for rule ${rule}`);
    return z.id;
};

export function createRomanceMinAge18Suite(): TestSuite {
    const suite = new TestSuite('RomanceMinAge18（提親、婚配、愛慕書信統一滿 18）');

    suite.test('門檻資料與共用常數相同（18）', () => {
        assert.equals(18, ADULT_ONLY_AGE);
        assert.equals(ADULT_ONLY_AGE, THROW.limits.romanceMinAge, 'life-throw-events romanceMinAge');
        assert.equals(ADULT_ONLY_AGE, BOND_STAGES_CONFIG.romanceMinAge, 'life-bond-stages romanceMinAge');
        assert.equals(ADULT_ONLY_AGE, LIFE_BONDS_CONFIG.marriageMinAge, 'life-bonds marriageMinAge');
    });

    suite.test('入口一：生活圈丟擲的異性落點（oppositeSingle）；17 與年齡不明退回友情', () => {
        const single = zoneId('oppositeSingle');
        const friend = zoneId('friend');
        const rel = { friendship: 60 };
        for (const [label, age, adult] of AGES) {
            const a = { id: 'a', gender: 'm' as const, age: age as number, role: 'general' as const };
            const t = { id: 't', gender: 'f' as const, age: 25, role: 'general' as const };
            const zone = classifyPersonZone(a, t, { friendship: 0 }, THROW);
            assert.equals(adult, zone === single, `${label} 主動方`);
            const zoneT = classifyPersonZone({ ...t, age: 25 }, { ...a, age: age as number }, { friendship: 0 }, THROW);
            assert.equals(adult, zoneT === single, `${label} 對方`);
            if (!adult) assert.equals(friend, classifyPersonZone(a, t, rel, THROW), `${label} 只走友情`);
        }
    });

    suite.test('入口二：婚戀階段（romance 線）；17 與年齡不明 underage，18 放行', () => {
        for (const [label, age, adult] of AGES) {
            const facts: BondStageFacts = {
                line: 'romance',
                a: { id: 'g_a', age: age as number, female: false },
                b: { id: 'g_b', age: 25, female: true },
                currentStage: 0, otherLineStage: 0, friendship: 100, deeds: {},
            };
            const res = evaluateBondStage(facts, BOND_STAGES_CONFIG);
            if (adult) assert.isTrue(res.blocked !== 'underage', `${label} 不應 underage`);
            else assert.equals('underage', res.blocked, label);
        }
    });

    suite.test('入口三：結親（marryConfidants）；17 與年齡不明 underage，18 可結', () => {
        const bride: LifeBondPerson = { id: 'g_b', age: 25, female: true };
        const friendship = LIFE_BONDS_CONFIG.confidantMinFriendship;
        const made = becomeConfidants([], bride, { id: 'g_a', age: 25, female: false }, friendship, 1);
        if (!made.ok) throw new Error(made.reason);
        for (const [label, age, adult] of AGES) {
            const groom: LifeBondPerson = { id: 'g_a', age: age as number, female: false };
            const out = marryConfidants(made.bonds, groom, bride, friendship, 2);
            if (adult) assert.isTrue(out.ok, `${label} 應可結親`);
            else assert.equals('underage', out.ok ? 'ok' : out.reason, label);
        }
    });

    suite.test('入口四：愛慕書信（情書台詞）；未滿 18 與年齡不明不播，18 照常', () => {
        const line = '我寫了一封情書給你，望你回信。';
        try {
            for (const [label, age, adult] of AGES) {
                setActualAgeSource(() => age);
                assert.equals(!adult, isLineBlockedFor('g', line), label);
            }
        } finally {
            setActualAgeSource(null);
        }
    });

    suite.test('提親（名門上門、當家判定）走同一個主閘 isAdultAge；17 與年齡不明不放行', () => {
        for (const [label, age, adult] of AGES) assert.equals(adult, isAdultAge(age), label);
    });

    suite.test('入口五：小互動 100 感情類（romance）；17 與年齡不明不挑中，18 可挑中', () => {
        const item: Duo100Item = {
            id: 'romance_probe', place: 'mkt_street', period: null, rel: 'stranger', romance: true,
            gestureA: 'yield', gestureB: 'yield',
            choices: [{ textKey: 'k1', resultKey: 'k2', affinity: 1 }, { textKey: 'k3', resultKey: 'k4', affinity: 0 }],
        };
        assert.equals(18, DUO100_ROMANCE_MIN_AGE);
        const stranger = (): Duo100PairFacts => ({ base: 'stranger', affinity: null, interacted: false });
        for (const [label, age, adult] of AGES) {
            const people: Duo100Person[] = [
                { id: 'p_a', age: age ?? null, student: false, dead: false },
                { id: 'p_b', age: 25, student: false, dead: false },
            ];
            const pick = pickDuo100([item], 'mkt_street', null, 0, people, stranger);
            assert.equals(adult, pick !== null, `${label} 感情類挑選`);
        }
    });

    return suite;
}
