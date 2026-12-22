/**
 * AcademyFinalAllocation.test.ts — 學府期末加點與奧義（PROG-2-12507）
 */
import { TestSuite, assert } from './TestRunner';
import {
    adjustFinalAlloc,
    applyFinalAlloc,
    canAddPoint,
    createFinalAllocState,
    remainingPointsOf,
    resetFinalAlloc,
    resolveAcademyOugi,
} from '../assets/scripts/core/systems/nurture/AcademyFinalAllocation';
import {
    ACADEMY_FINAL_ALLOC_I18N_KEYS,
    buildAcademyFinalAllocViewState,
} from '../assets/scripts/ui/core/AcademyFinalAllocView';
import type { AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import partZhTW from '../assets/resources/i18n/parts/ACADFINALALLOC.zh-TW.json';
import partZhCN from '../assets/resources/i18n/parts/ACADFINALALLOC.zh-CN.json';
import partJa from '../assets/resources/i18n/parts/ACADFINALALLOC.ja.json';
import partEn from '../assets/resources/i18n/parts/ACADFINALALLOC.en.json';

const BASE: AcademyStats = { str: 50, lea: 40, int: 30, pol: 20, cha: 10 };

export function createAcademyFinalAllocationSuite(): TestSuite {
    const suite = new TestSuite('AcademyFinalAllocation (學府期末加點與奧義)');

    suite.test('技能點＋知識點合併成期末點，負數與小數當 0／取整', () => {
        assert.equals(15, createFinalAllocState({ skillPoints: 10, knowledgePoints: 5 }).totalPoints);
        assert.equals(3, createFinalAllocState({ skillPoints: -4, knowledgePoints: 3.9 }).totalPoints);
    });

    suite.test('1 點＝1 屬性，單項上限 +30', () => {
        let s = createFinalAllocState({ skillPoints: 50, knowledgePoints: 0 });
        s = adjustFinalAlloc(s, 'str', 99);
        assert.equals(30, s.alloc.str);
        assert.equals(false, canAddPoint(s, 'str'));
        assert.equals(20, remainingPointsOf(s));
        assert.equals(80, applyFinalAlloc(BASE, s).str);
    });

    suite.test('不能超過可用點數，減點不會低於 0，重來歸零', () => {
        let s = createFinalAllocState({ skillPoints: 5, knowledgePoints: 0 });
        s = adjustFinalAlloc(s, 'int', 3);
        s = adjustFinalAlloc(s, 'pol', 10);
        assert.equals(2, s.alloc.pol);
        assert.equals(0, remainingPointsOf(s));
        s = adjustFinalAlloc(s, 'int', -9);
        assert.equals(0, s.alloc.int);
        assert.equals(5, remainingPointsOf(resetFinalAlloc(s)));
    });

    suite.test('奧義：評級 B 不解鎖；A 以上有專屬直接送專屬，沒有才升固有', () => {
        assert.equals('grade_too_low', resolveAcademyOugi({ grade: 'B', innateSkillId: 'x' }).reason);
        const a = resolveAcademyOugi({ grade: 'A', innateSkillId: 'innate_1', exclusiveSkillId: 'ex_1' });
        assert.equals('exclusive_skill', a.kind);
        assert.equals('ex_1', a.skillId);
        const s = resolveAcademyOugi({ grade: 'S', innateSkillId: 'innate_1', exclusiveSkillId: null });
        assert.equals('innate_upgrade', s.kind);
        assert.equals('innate_1', s.skillId);
        assert.equals('no_skill', resolveAcademyOugi({ grade: 'S' }).reason);
    });

    suite.test('畫面狀態：列、按鈕、奧義文字鍵', () => {
        let s = createFinalAllocState({ skillPoints: 2, knowledgePoints: 0 });
        s = adjustFinalAlloc(s, 'cha', 2);
        const v = buildAcademyFinalAllocViewState(BASE, s, resolveAcademyOugi({ grade: 'A', innateSkillId: 'k' }));
        const cha = v.rows.find((r) => r.key === 'cha')!;
        assert.equals(12, cha.after);
        assert.equals(true, cha.canRemove);
        assert.equals(false, cha.canAdd);
        assert.equals(false, v.warnUnspent);
        assert.equals('ui.academy.finalalloc.ougi.innate_upgrade', v.ougiTextKey);
        const locked = buildAcademyFinalAllocViewState(BASE, s, resolveAcademyOugi({ grade: 'C' }));
        assert.equals('ui.academy.finalalloc.ougi.locked_grade_too_low', locked.ougiTextKey);
    });

    suite.test('四語都有全部文字鍵', () => {
        const parts: Record<string, Record<string, string>> = { 'zh-TW': partZhTW, 'zh-CN': partZhCN, ja: partJa, en: partEn };
        for (const lang of Object.keys(parts)) {
            for (const key of ACADEMY_FINAL_ALLOC_I18N_KEYS) {
                assert.isTrue(!!parts[lang][key], `${lang} 缺 ${key}`);
            }
        }
    });

    return suite;
}
