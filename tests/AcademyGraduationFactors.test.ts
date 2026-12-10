/**
 * AcademyGraduationFactors.test.ts — 學府結業產出藍／紅／綠因子純邏輯單元測試（尚未接線）
 */
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_ACADEMY_GRADUATION_FACTOR_CONFIG,
    rollGraduationFactors,
    type AcademyGraduationFactorConfig,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationFactors';
import { AcademyRng } from '../assets/scripts/core/systems/nurture/AcademyDeterministicRng';
import { applyAcademyGraduation, type AcademyGrade } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import * as fs from 'fs';
import * as path from 'path';

function seedOf(i: number): string {
    return i.toString(16).padStart(64, '0');
}

function rollMany(grade: AcademyGrade, count: number, config?: AcademyGraduationFactorConfig, green?: string[]) {
    const out: ReturnType<typeof rollGraduationFactors>[] = [];
    for (let i = 0; i < count; i++) {
        out.push(rollGraduationFactors({ grade, greenCandidates: green }, new AcademyRng(seedOf(i + 1)), config));
    }
    return out;
}

export function createAcademyGraduationFactorsSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationFactors (G09)');

    suite.test('academy-graduation-factors.json 與預設常數同步', () => {
        const filePath = path.resolve(__dirname, '../assets/resources/data/academy-graduation-factors.json');
        const loaded = JSON.parse(fs.readFileSync(filePath, 'utf8')) as AcademyGraduationFactorConfig;
        assert.equals(JSON.stringify(DEFAULT_ACADEMY_GRADUATION_FACTOR_CONFIG), JSON.stringify(loaded));
    });

    suite.test('同種子同結果（可重播）', () => {
        const a = rollGraduationFactors({ grade: 'S', greenCandidates: ['tac_a', 'tac_b'] }, new AcademyRng(seedOf(7)));
        const b = rollGraduationFactors({ grade: 'S', greenCandidates: ['tac_a', 'tac_b'] }, new AcademyRng(seedOf(7)));
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('S 評級固定 2 顆、A 評級固定 1 顆', () => {
        for (const r of rollMany('S', 50, undefined, ['tac_a'])) assert.equals(2, r.length);
        for (const r of rollMany('A', 50, undefined, ['tac_a'])) assert.equals(1, r.length);
    });

    suite.test('B／C 評級至多 1 顆（額外機率擲一顆）', () => {
        for (const grade of ['B', 'C'] as AcademyGrade[]) {
            for (const r of rollMany(grade, 100, undefined, ['tac_a'])) {
                assert.isTrue(r.length <= 1, `${grade} 不應超過 1 顆`);
            }
        }
    });

    suite.test('永遠不產白色，只出藍／紅／綠', () => {
        const seen = new Set<string>();
        for (const r of rollMany('S', 200, undefined, ['tac_a'])) {
            for (const f of r) seen.add(f.color);
        }
        for (const c of seen) assert.isTrue(c === 'blue' || c === 'red' || c === 'green', `不該出現 ${c}`);
        assert.isTrue(seen.has('blue') && seen.has('red') && seen.has('green'), '三色應都有機會出現');
    });

    suite.test('沒有綠色候選時不產綠色因子', () => {
        for (const r of rollMany('S', 200)) {
            for (const f of r) assert.isTrue(f.color !== 'green', '無候選不應產綠');
        }
    });

    suite.test('綠色因子只取候選戰法（去重、忽略空字串）', () => {
        const candidates = ['tac_x', '', 'tac_x', 'tac_y', '  '];
        const keys = new Set<string>();
        for (const r of rollMany('S', 200, undefined, candidates)) {
            for (const f of r) {
                if (f.color === 'green') keys.add(f.key);
            }
        }
        assert.isTrue(keys.size > 0, '應有綠色產出');
        for (const k of keys) assert.isTrue(k === 'tac_x' || k === 'tac_y', `綠色鍵不在候選內：${k}`);
    });

    suite.test('星等落在 1～5，且依評級權重分布（S 不出 1～2 星、C 不出 4 星以上）', () => {
        for (const r of rollMany('S', 100, undefined, ['tac_a'])) {
            for (const f of r) assert.inRange(f.stars, 3, 5);
        }
        for (const r of rollMany('C', 200, undefined, ['tac_a'])) {
            for (const f of r) assert.inRange(f.stars, 1, 3);
        }
    });

    suite.test('existing 已有值時回傳副本、不擲骰', () => {
        const rng = new AcademyRng(seedOf(9));
        const before = rng.stepIndex;
        const existing = [{ color: 'red' as const, key: 'lifespan', stars: 2 as const }];
        const out = rollGraduationFactors({ grade: 'S', greenCandidates: ['tac_a'], existing }, rng);
        assert.equals(JSON.stringify(existing), JSON.stringify(out));
        assert.equals(before, rng.stepIndex);
        assert.isTrue(out !== existing, '應回傳副本而非原陣列');
    });

    suite.test('existing 為空陣列時不擲骰（舊快照視為已結算）', () => {
        const rng = new AcademyRng(seedOf(10));
        const before = rng.stepIndex;
        const out = rollGraduationFactors({ grade: 'S', greenCandidates: ['tac_a'], existing: [] }, rng);
        assert.lengthEquals(0, out);
        assert.equals(before, rng.stepIndex);
    });

    suite.test('自訂設定：只開藍色時結果全為藍', () => {
        const config: AcademyGraduationFactorConfig = {
            ...DEFAULT_ACADEMY_GRADUATION_FACTOR_CONFIG,
            colorWeights: { blue: 1, red: 0, green: 0 },
        };
        for (const r of rollMany('S', 30, config, ['tac_a'])) {
            for (const f of r) assert.equals('blue', f.color);
        }
    });

    suite.test('全部色池為空或權重為零時不拋錯、回傳空陣列', () => {
        const config: AcademyGraduationFactorConfig = {
            ...DEFAULT_ACADEMY_GRADUATION_FACTOR_CONFIG,
            keyPools: { blue: [], red: [] },
        };
        const out = rollGraduationFactors({ grade: 'S' }, new AcademyRng(seedOf(11)), config);
        assert.lengthEquals(0, out);
    });

    suite.test('applyAcademyGraduation：新快照擲因子並寫回武將；舊快照不補擲、綠色候選排除已學會', () => {
        const child = { id: 'child-g09', name: '少主', str: 1, lea: 1, int: 1, pol: 1, cha: 1, learnedTactics: ['tac_known'] } as unknown as GeneralConfig;
        const base = {
            graduated: true, childId: 'child-g09',
            stats: { str: 300, lea: 300, int: 300, pol: 300, cha: 300 },
            learnedTactics: [], learnedTraits: [], gimmickStatePayload: {}, chronicles: [],
        };
        const snap = (extra: Record<string, unknown>) => ({ ...base, ...extra } as unknown as AcademyStateSnapshot);
        const fresh = applyAcademyGraduation(child, snap({ inheritSeedHex: seedOf(9) }), { greenCandidates: ['tac_known', 'tac_x'] });
        assert.equals('S', fresh.grade);
        assert.isTrue((fresh.graduationFactors ?? []).length >= 2);
        assert.equals(JSON.stringify(fresh.graduationFactors), JSON.stringify(fresh.general.academyGraduationFactors));
        assert.isTrue((fresh.graduationFactors ?? []).every((f) => f.color !== 'green' || f.key === 'tac_x'));
        const again = applyAcademyGraduation(child, snap({ inheritSeedHex: seedOf(9) }), { greenCandidates: ['tac_known', 'tac_x'] });
        assert.equals(JSON.stringify(fresh.graduationFactors), JSON.stringify(again.graduationFactors));
        const old = applyAcademyGraduation(child, snap({}), { greenCandidates: ['tac_x'] });
        assert.lengthEquals(0, old.graduationFactors ?? []);
        assert.isTrue(old.general.academyGraduationFactors === undefined);
        const kept = applyAcademyGraduation(child, snap({ inheritSeedHex: seedOf(9), graduatedFactors: [{ color: 'red', key: 'lifespan', stars: 2 }] }));
        assert.lengthEquals(1, kept.graduationFactors ?? []);
        assert.equals('red', kept.graduationFactors![0].color);
    });

    suite.test('結算旗標為空因子清單（C 級或沒擲到因子）時，武將未寫回仍要套用適性加成（審查中 3）', () => {
        const child = { id: 'child-grad-flag', name: '少主', troopAptitude: { CAVALRY: 'C' }, learnedTactics: [] } as unknown as GeneralConfig;
        const snapEmptySettled = {
            graduated: true, childId: 'child-grad-flag',
            stats: { str: 100, lea: 100, int: 100, pol: 100, cha: 100 },
            learnedTactics: [], learnedTraits: [], gimmickStatePayload: {}, chronicles: [],
            graduatedFactors: [], pendingAptitudeBoosts: ['troop:CAVALRY'],
        } as unknown as AcademyStateSnapshot;
        const out = applyAcademyGraduation(child, snapEmptySettled);
        assert.equals('B', (out.general as unknown as { troopAptitude: Record<string, string> }).troopAptitude.CAVALRY);
        assert.equals(1, out.aptitudeBoosts?.length ?? 0);
    });

    suite.test('空因子清單的重入：武將已寫回結算旗標後再結算，適性加成不得重複加', () => {
        const child = { id: 'child-grad-reentry', name: '少主', troopAptitude: { CAVALRY: 'C' }, learnedTactics: [] } as unknown as GeneralConfig;
        const pre = {
            graduated: true, childId: 'child-grad-reentry',
            stats: { str: 100, lea: 100, int: 100, pol: 100, cha: 100 },
            learnedTactics: [], learnedTraits: [], gimmickStatePayload: {}, chronicles: [],
            pendingAptitudeBoosts: ['troop:CAVALRY'],
        } as unknown as AcademyStateSnapshot;
        const first = applyAcademyGraduation(child, pre);
        const finalSnap = { ...pre, graduatedFactors: [] } as unknown as AcademyStateSnapshot;
        const second = applyAcademyGraduation(first.general, finalSnap);
        assert.equals('B', (second.general as unknown as { troopAptitude: Record<string, string> }).troopAptitude.CAVALRY);
        assert.equals(JSON.stringify(first.general), JSON.stringify(second.general));
    });

    return suite;
}
