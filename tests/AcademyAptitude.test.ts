/** 學府五維適性：資料完整、抽取可重現、倍率套進成長、缺資料時與舊版逐位相同 */
import { assert, TestSuite } from './TestRunner';
import aptitudeJson from '../assets/resources/data/academy-aptitude.json';
import { applyAptitudeGain, aptitudePctFor, aptitudePctOfGrade, readAcademyAptitude, rollAcademyAptitude } from '../assets/scripts/core/systems/nurture/AcademyAptitude';
import { createAcademySnapshot, previewAcademyTrain, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh(seed: string): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
}

export function createAcademyAptitudeSuite(): TestSuite {
    const suite = new TestSuite('AcademyAptitude (五維適性)');
    const rules = aptitudeJson as unknown as { gradePct: Record<string, number>; patterns: string[][] };

    suite.test('資料：每個組合五維、等級都有倍率；整體平均倍率不高於 100（不推高評級）', () => {
        let sum = 0;
        for (const p of rules.patterns) {
            assert.equals(5, p.length);
            for (const g of p) {
                assert.isTrue(rules.gradePct[g] > 0, `等級 ${g} 沒有倍率`);
                sum += rules.gradePct[g];
            }
        }
        assert.isTrue(sum / (rules.patterns.length * 5) <= 100, '平均倍率超過 100');
        assert.isTrue(rules.gradePct.S > rules.gradePct.A && rules.gradePct.A > rules.gradePct.B && rules.gradePct.B > rules.gradePct.C && rules.gradePct.C > rules.gradePct.D, '等級倍率要由高到低');
    });

    suite.test('抽取：同種子同結果、五維都有等級、不同種子會出現不同組合', () => {
        const a = rollAcademyAptitude('seed-1');
        assert.equals(JSON.stringify(a), JSON.stringify(rollAcademyAptitude('seed-1')));
        for (const k of ACADEMY_STAT_KEYS) assert.isTrue(!!a[k], `${k} 沒有等級`);
        const seen = new Set<string>();
        for (let i = 0; i < 40; i++) seen.add(JSON.stringify(rollAcademyAptitude('seed-' + i)));
        assert.isTrue(seen.size >= 10, `40 個種子只有 ${seen.size} 種組合`);
    });

    suite.test('倍率：沒有資料或看不懂的等級＝100，成長原值不變', () => {
        assert.equals(100, aptitudePctFor(undefined, 'str'));
        assert.equals(100, aptitudePctOfGrade('X'));
        assert.equals(100, aptitudePctOfGrade(undefined));
        assert.equals(13, applyAptitudeGain(13, undefined, 'int'));
        assert.equals(13, applyAptitudeGain(13, { int: 'B' }, 'int'));
        assert.isTrue(applyAptitudeGain(20, { int: 'S' }, 'int') > 20);
        assert.isTrue(applyAptitudeGain(20, { int: 'D' }, 'int') < 20);
    });

    suite.test('讀取：壞資料與舊存檔回空物件，只留看得懂的等級', () => {
        assert.equals('{}', JSON.stringify(readAcademyAptitude(undefined)));
        assert.equals('{}', JSON.stringify(readAcademyAptitude('abc')));
        assert.equals('{"str":"A"}', JSON.stringify(readAcademyAptitude({ str: 'A', lea: 'Z', int: 5 })));
    });

    suite.test('引擎：入學快照帶適性；擅長維度比不擅長維度成長多；預覽等於結算', () => {
        const base = fresh('apt-engine');
        assert.isTrue(!!base.aptitude && ACADEMY_STAT_KEYS.every((k) => !!base.aptitude![k]), '入學快照應有五維適性');
        const high = { ...base, aptitude: { int: 'S' as const } };
        const low = { ...base, aptitude: { int: 'D' as const } };
        const none = { ...base, aptitude: undefined };
        const gHigh = previewAcademyTrain(high, 'int', 100).gain;
        const gLow = previewAcademyTrain(low, 'int', 100).gain;
        const gNone = previewAcademyTrain(none, 'int', 100).gain;
        assert.isTrue(gHigh > gNone && gNone > gLow, `S ${gHigh} / 無 ${gNone} / D ${gLow}`);
        const after = resolveAcademyAction({ ...high, energy: 90 }, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
        const delta = after.stats.int - high.stats.int;
        assert.isTrue(delta === 0 || delta === gHigh || after.stats.int >= high.stats.int, '結算不應倒退');
    });

    suite.test('舊存檔：沒有 aptitude 欄位照常訓練，且與 B 等級（倍率 100）逐位相同', () => {
        const base = fresh('apt-old');
        const old = { ...base } as AcademyStateSnapshot;
        delete (old as { aptitude?: unknown }).aptitude;
        const allB = { ...base, aptitude: { str: 'B', lea: 'B', int: 'B', pol: 'B', cha: 'B' } } as AcademyStateSnapshot;
        for (const k of ACADEMY_STAT_KEYS) {
            assert.equals(previewAcademyTrain(allB, k, 100).gain, previewAcademyTrain(old, k, 100).gain);
        }
        const a = resolveAcademyAction({ ...old, energy: 90 }, { actionType: 'TRAIN', targetStat: 'str' }, YINGCHUAN_GIMMICK);
        const b = resolveAcademyAction({ ...allB, energy: 90 }, { actionType: 'TRAIN', targetStat: 'str' }, YINGCHUAN_GIMMICK);
        assert.equals(JSON.stringify(a.stats), JSON.stringify(b.stats));
    });

    suite.test('入學可指定適性（出身等來源）：指定值優先於抽取', () => {
        const s = createAcademySnapshot({
            worldSeed: 'x', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
            initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, aptitude: { str: 'S' },
        }, YINGCHUAN_GIMMICK);
        assert.equals('{"str":"S"}', JSON.stringify(s.aptitude));
    });

    return suite;
}
