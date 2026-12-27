/** 戰法查不到名稱時顯示「無名戰法」，任何取名後備都不露代號 */
import { assert, TestSuite } from './TestRunner';
import { setTacticFallbackHost, tacticLabelOrUnnamed, unnamedTacticName } from '../assets/scripts/core/systems/TacticFallbackName';
import { buildDs3TacticRows } from '../assets/scripts/ui/components/character-ds3/CharacterDs3TacticsChild';
import { buildTacticsTabView } from '../assets/scripts/core/systems/TacticsTabView';
import { finalAllocSkillName } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { skillNameOf } from '../assets/scripts/core/systems/skill/SkillCatalog';
import { describeMentorTriggers } from '../assets/scripts/ui/core/NurtureFlowController';
import { buildSkills } from '../assets/scripts/ui/general-detail/GeneralDetailModel';
import { academyGraduationTexts } from '../assets/scripts/ui/core/AcademyGraduationView';

export function createTacticFallbackNameSuite(): TestSuite {
    const suite = new TestSuite('TacticFallbackName（無名戰法後備）');
    suite.test('各畫面後備不露代號；中文招名照舊', () => {
        const none = () => undefined;
        const rows = buildDs3TacticRows({ tacticSlots: [{ tacticId: 'TAC_X' }] } as never, none);
        assert.equals('無名戰法', rows.learned[0].name);
        const old = buildDs3TacticRows({ learnedTactics: ['tactic-x', '火攻'], inspiredTactics: ['TACTIC_X'] }, none);
        assert.equals('無名戰法,火攻', old.learned.map((r) => r.name).join());
        assert.equals('無名戰法', old.inspired[0].name);
        assert.equals('無名戰法', buildTacticsTabView({ mainTacticId: null, learned: ['TAC_X'], learnable: [], locked: [], lookup: none }).learned[0].name);
        assert.equals('無名戰法', finalAllocSkillName('TAC_X', none, (k) => k));
        const grad = academyGraduationTexts({ grade: 'A', statTotal: 0, newTactics: ['TACTIC_X'], traits: [] } as never);
        assert.isFalse(grad.academyGradTactics.indexOf('TACTIC_X') >= 0, grad.academyGradTactics);
    });
    suite.test('有翻譯用翻譯；開發模式警告帶代號、同一代號只印一次', () => {
        const warn = console.warn;
        const lines: string[] = [];
        console.warn = (m: string) => { lines.push(m); };
        try {
            setTacticFallbackHost({ t: (k) => (k === 'ui.tactic.unnamed' ? 'Unnamed Tactic' : k), dev: true });
            assert.equals('Unnamed Tactic', unnamedTacticName('TAC_WARN_ONCE'));
            unnamedTacticName('TAC_WARN_ONCE');
            assert.equals(1, lines.length);
            assert.isTrue(lines[0].indexOf('TAC_WARN_ONCE') >= 0);
            assert.equals('遺計', tacticLabelOrUnnamed('遺計'));
        } finally {
            console.warn = warn;
            setTacticFallbackHost({ t: null, dev: false });
        }
    });
    suite.test('有名稱的代號不退成無名戰法：支援卡語系鍵、學府技能表、靈感表', () => {
        setTacticFallbackHost({ t: (k) => (k === 'ui.academy.flow.tactic.TACA_01' ? '識人慧眼' : k), dev: false });
        try {
            assert.equals('識人慧眼', unnamedTacticName('TACA_01'));
            assert.equals(skillNameOf('TAC_YIJI'), unnamedTacticName('TAC_YIJI'));
        } finally {
            setTacticFallbackHost({ t: null, dev: false });
        }
    });
    suite.test('TACA_ 代號、培育靈感提示、武將詳情都不露代號', () => {
        assert.equals('無名戰法', tacticLabelOrUnnamed('TACA_99'));
        const note = describeMentorTriggers(undefined, [{ mentorId: 'm', tacticId: 'TAC_X' }] as never, [], undefined);
        assert.isTrue(note.indexOf('TAC_X') < 0 && note.indexOf('無名戰法') >= 0, note);
        const view = buildSkills({ general: { id: 'g', tacticSlots: [{ tacticId: 'TAC_X' }] }, tactics: new Map(), ultimates: new Map() } as never);
        assert.equals('無名戰法', view.tactics[0].name);
    });
    return suite;
}
