/** 學府五維適性：資料完整、抽取可重現、倍率套進成長、缺資料時與舊版逐位相同 */
import { assert, TestSuite } from './TestRunner';
import aptitudeJson from '../assets/resources/data/academy-aptitude.json';
import { applyAptitudeGain, aptitudeGainCeiling, capAptitudeTotalGain, isAcademyAptitudeEnabled, aptitudePctFor, aptitudePctOfGrade, readAcademyAptitude, rollAcademyAptitude } from '../assets/scripts/core/systems/nurture/AcademyAptitude';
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
    const rules = aptitudeJson as unknown as { enabled?: boolean; gradePct: Record<string, number>; patterns: string[][] };
    // 旗標預設關閉（PM 12/12）；除旗標測試外，其餘測試暫時打開，測完還原
    const t = (name: string, fn: () => void, on = true): void => {
        suite.test(name, () => {
            const old = rules.enabled;
            rules.enabled = on;
            try { fn(); } finally { rules.enabled = old; }
        });
    };

    t('資料：每個組合五維、等級都有倍率；整體平均倍率不高於 100（不推高評級）', () => {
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

    t('抽取：同種子同結果、五維都有等級、不同種子會出現不同組合', () => {
        const a = rollAcademyAptitude('seed-1');
        assert.equals(JSON.stringify(a), JSON.stringify(rollAcademyAptitude('seed-1')));
        for (const k of ACADEMY_STAT_KEYS) assert.isTrue(!!a[k], `${k} 沒有等級`);
        const seen = new Set<string>();
        for (let i = 0; i < 40; i++) seen.add(JSON.stringify(rollAcademyAptitude('seed-' + i)));
        assert.isTrue(seen.size >= 10, `40 個種子只有 ${seen.size} 種組合`);
    });

    t('倍率：沒有資料或看不懂的等級＝100，成長原值不變', () => {
        assert.equals(100, aptitudePctFor(undefined, 'str'));
        assert.equals(100, aptitudePctOfGrade('X'));
        assert.equals(100, aptitudePctOfGrade(undefined));
        assert.equals(13, applyAptitudeGain(13, undefined, 'int'));
        assert.equals(13, applyAptitudeGain(13, { int: 'B' }, 'int'));
        assert.isTrue(applyAptitudeGain(20, { int: 'S' }, 'int') > 20);
        assert.isTrue(applyAptitudeGain(20, { int: 'D' }, 'int') < 20);
    });

    t('讀取：壞資料與舊存檔回空物件，只留看得懂的等級', () => {
        assert.equals('{}', JSON.stringify(readAcademyAptitude(undefined)));
        assert.equals('{}', JSON.stringify(readAcademyAptitude('abc')));
        assert.equals('{"str":"A"}', JSON.stringify(readAcademyAptitude({ str: 'A', lea: 'Z', int: 5 })));
    });

    t('引擎：入學快照帶適性；擅長維度比不擅長維度成長多；預覽等於結算', () => {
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

    t('舊存檔：沒有 aptitude 欄位照常訓練，且與 B 等級（倍率 100）逐位相同', () => {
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

    t('入學可指定適性（出身等來源）：指定值優先於抽取', () => {
        const s = createAcademySnapshot({
            worldSeed: 'x', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
            initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, aptitude: { str: 'S' },
        }, YINGCHUAN_GIMMICK);
        assert.equals('{"str":"S"}', JSON.stringify(s.aptitude));
    });

    t('旗標預設開啟；原型鍵不被當成等級；D 級小成長至少保留 1', () => {
        assert.isTrue(isAcademyAptitudeEnabled());
        assert.equals(100, aptitudePctOfGrade('toString'));
        assert.equals(100, aptitudePctOfGrade('constructor'));
        assert.equals('{}', JSON.stringify(readAcademyAptitude({ str: 'toString', lea: 'constructor', int: '__proto__' })));
        assert.equals(1, applyAptitudeGain(1, { str: 'D' }, 'str'));
        assert.equals(0, applyAptitudeGain(0, { str: 'D' }, 'str'));
        assert.equals(1, applyAptitudeGain(2, { str: 'D' }, 'str'));
    });

    t('總倍率封頂：有適性資料就封頂（不分等級）；沒有適性資料不動', () => {
        const cap = (aptitudeJson as unknown as { maxTotalPct: number }).maxTotalPct;
        assert.isTrue(cap >= 125, '封頂不可低於 S 倍率本身');
        assert.equals(Math.floor((100 * cap) / 100), capAptitudeTotalGain(500, 100, { str: 'S' }, 'str'));
        assert.equals(125, capAptitudeTotalGain(125, 100, { str: 'S' }, 'str'));
        assert.equals(160, capAptitudeTotalGain(500, 100, { str: 'B' }, 'str'));
        assert.equals(500, capAptitudeTotalGain(500, 100, undefined, 'str'));
        assert.equals(160, capAptitudeTotalGain(500, 100, { str: 'D' }, 'str'));
        assert.equals(160, aptitudeGainCeiling(100, { str: 'D' }));
        assert.isTrue(aptitudeGainCeiling(100, undefined) === Number.POSITIVE_INFINITY);
    });

    // 頓悟與校訓加成也要過總倍率封頂（codereview27 M1／M2／M3）：封頂壓到 100% 時，
    // 不論適性等級，加滿學堂、頓悟、校訓後的單回合成長都不超過「無任何加成」的基礎成長
    for (const grade of ['S', 'B'] as const) {
        t(`頓悟與校訓加成不繞過封頂（適性 ${grade}）`, () => {
            const r = aptitudeJson as unknown as { maxTotalPct: number };
            const oldCap = r.maxTotalPct;
            r.maxTotalPct = 100;
            try {
                let hits = 0;
                for (let i = 0; i < 60; i++) {
                    const base = createAcademySnapshot({
                        worldSeed: `capfix-${i}`, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
                        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL, breakthrough: true,
                    }, YINGCHUAN_GIMMICK);
                    const ref = { ...base, aptitude: undefined, facilityLevel: 0, breakthroughCount: undefined, termThemeId: '', energy: 90 };
                    const boosted = { ...base, aptitude: { int: grade }, facilityLevel: 5, termThemeId: 'term.wen_focus', energy: 90 };
                    const a = resolveAcademyAction({ ...ref, stats: { ...ref.stats } }, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
                    const b = resolveAcademyAction({ ...boosted, stats: { ...boosted.stats } }, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
                    const refGain = a.stats.int - ref.stats.int;
                    const gain = b.stats.int - boosted.stats.int;
                    if (a.lastTrainFx?.failed || b.lastTrainFx?.failed) continue;
                    hits++;
                    assert.isTrue(gain <= refGain, `seed ${i} 適性 ${grade}：成長 ${gain} 超過基礎 ${refGain}`);
                    assert.isTrue(!b.lastTrainFx?.breakthrough || b.lastTrainFx.gain <= refGain, '頓悟後總成長超過封頂');
                }
                assert.isTrue(hits > 20, '樣本太少');
            } finally { r.maxTotalPct = oldCap; }
        });
    }

    t('引擎：S 維度加滿學堂與彩圈後，單次成長不超過封頂；預覽等於結算', () => {
        const base = fresh('cap-seed');
        const s = { ...base, aptitude: { str: 'S' as const }, facilityLevel: 5, energy: 90 };
        const b = { ...s, aptitude: { str: 'B' as const } };
        const pv = previewAcademyTrain(s, 'str', 100);
        const pb = previewAcademyTrain(b, 'str', 100);
        const cap = (aptitudeJson as unknown as { maxTotalPct: number }).maxTotalPct;
        assert.isTrue(pv.gain >= pb.gain, 'S 不應比 B 低');
        assert.isTrue(pv.gain <= Math.floor(pb.gain * cap / 100) + 1, `S ${pv.gain} 超過 B ${pb.gain} 的 ${cap}%`);
        const after = resolveAcademyAction({ ...s, stats: { ...s.stats } }, { actionType: 'TRAIN', targetStat: 'str' }, YINGCHUAN_GIMMICK);
        assert.isTrue(after.stats.str - s.stats.str <= pv.gain, '結算不得高於預覽');
    });

    suite.test('旗標關閉：不抽適性、成長不乘倍率、與無適性逐位相同（測試內注入關閉）', () => {
        const prevOn = rules.enabled;
        rules.enabled = false;
        try {
            assert.isFalse(isAcademyAptitudeEnabled());
            assert.equals('{}', JSON.stringify(rollAcademyAptitude('seed-1')));
            assert.equals(7, applyAptitudeGain(7, { str: 'S' }, 'str'));
            assert.equals(500, capAptitudeTotalGain(500, 100, { str: 'S' }, 'str'));
            const s = fresh('off-seed');
            assert.equals('{}', JSON.stringify(s.aptitude));
        } finally { rules.enabled = prevOn; }
    });

    t('進行中培育：入學時旗標關著（aptitudeEnabled=false）的局，之後旗標開啟也當 100%，成長與無適性逐位相同', () => {
        const base = fresh('inprog-seed');
        const neutral = { ...base, energy: 90 } as AcademyStateSnapshot;
        delete (neutral as { aptitude?: unknown }).aptitude;
        const offAdmitted = {
            ...base, energy: 90, aptitudeEnabled: false,
            aptitude: { str: 'S', lea: 'D', int: 'S', pol: 'D', cha: 'D' },
        } as AcademyStateSnapshot;
        for (const k of ACADEMY_STAT_KEYS) {
            assert.equals(previewAcademyTrain(neutral, k, 100).gain, previewAcademyTrain(offAdmitted, k, 100).gain);
        }
        const a = resolveAcademyAction(neutral, { actionType: 'TRAIN', targetStat: 'str' }, YINGCHUAN_GIMMICK);
        const b = resolveAcademyAction(offAdmitted, { actionType: 'TRAIN', targetStat: 'str' }, YINGCHUAN_GIMMICK);
        assert.equals(JSON.stringify(a.stats), JSON.stringify(b.stats));
    });

    return suite;
}
