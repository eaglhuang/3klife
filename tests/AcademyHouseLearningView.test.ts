/**
 * AcademyHouseLearningView.test.ts — 結業畫面的家學層級與榮譽稱號文字（PROG-2-11901 PR B）
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyGraduationResult } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { academyGraduationTexts, houseLearningLines } from '../assets/scripts/ui/core/AcademyGraduationView';

function resultOf(partial: Partial<AcademyGraduationResult>, grades: Array<'S' | 'A' | 'B' | 'C'> = ['A']): AcademyGraduationResult {
    const history = grades.map((grade, i) => ({ cohort: i + 1, academyId: 'ACAD_YINGCHUAN', grade, titleId: null, factors: [], mentorBonds: {} }));
    return {
        general: { id: 'g', name: '少主', academyGraduateHistory: history } as unknown as GeneralConfig,
        grade: 'A', statTotal: 500, newTactics: [], traits: [], careerMark: null,
        ...partial,
    } as AcademyGraduationResult;
}

export function createAcademyHouseLearningViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyHouseLearningView (結業畫面家學層級)');

    suite.test('沒有累積（功能關閉或重入）時不多出文字', () => {
        assert.equals(0, houseLearningLines(resultOf({ houseLearning: null })).length);
        assert.equals(0, houseLearningLines(resultOf({})).length);
    });

    suite.test('顯示層級與本次點數；層級沒升就不出解鎖行', () => {
        const lines = houseLearningLines(resultOf({ houseLearning: { gain: 20, points: 25, levelBefore: 1, levelAfter: 1 } }));
        assert.equals(1, lines.length);
        assert.isTrue(lines[0].includes('Lv.1') && lines[0].includes('+20') && lines[0].includes('25'));
    });

    suite.test('層級升級列出新解鎖項目（不重複列舊的）', () => {
        const lines = houseLearningLines(resultOf({ houseLearning: { gain: 30, points: 95, levelBefore: 2, levelAfter: 3 } }));
        assert.equals(2, lines.length);
        assert.isTrue(lines[1].includes('因子再入學') && lines[1].includes('課程偏向'));
        assert.isFalse(lines[1].includes('師恩傳承'));
    });

    suite.test('同校集滿 S／A／B／C 四評級才有榮譽稱號，缺一不出', () => {
        const house = { gain: 6, points: 210, levelBefore: 5, levelAfter: 5 };
        const full = houseLearningLines(resultOf({ houseLearning: house }, ['S', 'A', 'B', 'C']));
        assert.isTrue(full.some((l) => l.includes('榮譽稱號') && l.includes('潁川全才')));
        const partial = houseLearningLines(resultOf({ houseLearning: house }, ['S', 'A', 'B']));
        assert.isFalse(partial.some((l) => l.includes('榮譽稱號')));
    });

    suite.test('結算彈窗文字把家學行接在生平印記後面，語系有查表時走查表', () => {
        const texts = academyGraduationTexts(resultOf({ houseLearning: { gain: 20, points: 20, levelBefore: 0, levelAfter: 1 } }), {
            lookup: (key) => (key === 'ui.academy.graduation.house' ? 'HOUSE {0}/{1}/{2}' : key),
        });
        assert.isTrue(texts.academyGradCareerMark.includes('HOUSE 1/20/20'));
    });

    return suite;
}
