/**
 * DeployAgeRule — 出戰規則：滿 15 歲且學府結業；15 歲以下不能培育、不能出戰；舊存檔原本能出戰的不收回。
 * 不加存檔欄位：新規則之後的子嗣／投靠少年在 hiddenFlags 掛 needs-academy，舊資料沒有就照舊。
 */
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { NurtureService } from '../assets/scripts/core/services/NurtureService';
import { buildStarterYouth } from '../assets/scripts/core/services/StarterYouthService';
import { checkDeployable, NEEDS_ACADEMY_FLAG } from '../assets/scripts/core/systems/BattleRoster';
import { guestScholarMentorCard } from '../assets/scripts/core/systems/LineageMilestones';
import { NurtureFlowController } from '../assets/scripts/ui/core/NurtureFlowController';
import { AcademyFlowController } from '../assets/scripts/ui/core/AcademyFlowController';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { TestSuite, assert } from './TestRunner';

const person = (patch: Record<string, unknown>): GeneralConfig =>
    ({ id: 'kid', name: '子', gender: '男', age: 15, str: 50, int: 50, lea: 50, pol: 50, cha: 50, vitality: 100, maxVitality: 100, ...patch }) as unknown as GeneralConfig;
const born = (patch: Record<string, unknown> = {}): GeneralConfig => person({ fate: { choice: 'accept' }, hiddenFlags: [], ...patch });
const eligible = (g: GeneralConfig): boolean => checkDeployable(g).eligible;
const flagsOf = (g: GeneralConfig): string[] => (g as { hiddenFlags?: string[] }).hiddenFlags ?? [];

/** 照服務層把一位子嗣培育到畢業（keep＝先保留成績單再定型） */
function nurtureToGraduate(child: GeneralConfig, keep = false): GeneralConfig {
    const roster = new InMemoryRosterStore([child]);
    const service = new NurtureService(roster, { random: () => 0.5, currentSeason: () => 3 });
    service.startWithCards(child.id, [guestScholarMentorCard(child.id)]);
    for (let turn = 0; turn < 80 && service.getSession(child.id)?.status === 'active'; turn++) {
        service.train(child.id, (service.getSession(child.id)!.vigor < 30 ? 'rest' : 'str') as never);
    }
    if (keep) { service.keepReport(child.id); service.commitReport(child.id, 0); } else service.graduate(child.id);
    return roster.getAll()[0] as GeneralConfig;
}

export function createDeployAgeRuleSuite(): TestSuite {
    const suite = new TestSuite('DeployAgeRule (滿 15 且學府結業才能出戰)');

    suite.test('舊存檔原本能出戰的不收回：培育畢業的 5 歲子嗣、投靠少年、抽卡武將', () => {
        assert.isTrue(eligible(born({ age: 5, graduationRating: 'B' })));
        assert.isTrue(eligible(person({ youth: { enrollAge: 15, adultAge: 28 } })));
        assert.isTrue(eligible(person({ age: 28 })));
    });

    suite.test('新規則的子嗣：沒念學府、或未滿 15 一律擋', () => {
        const flagged = (patch: Record<string, unknown>) => born({ graduationRating: 'B', hiddenFlags: [NEEDS_ACADEMY_FLAG], ...patch });
        assert.equals('not-graduated', checkDeployable(flagged({ age: 20 })).reasons.join(','), '只有培育畢業');
        assert.equals('not-graduated', checkDeployable(flagged({ age: 14, academyGradSettled: true })).reasons.join(','), '14 歲');
        assert.isTrue(eligible(flagged({ age: 15, academyGradSettled: true })));
        assert.equals('not-graduated', checkDeployable(born({ age: 20 })).reasons.join(','), '沒畢業的子嗣照舊擋');
    });

    suite.test('大廳任務不算出戰；劇情場特許接口只放行指定的人', () => {
        const waiting = born({ graduationRating: 'B', hiddenFlags: [NEEDS_ACADEMY_FLAG] });
        assert.isTrue(checkDeployable(waiting, { academyNotRequired: true }).eligible);
        assert.isTrue(checkDeployable(waiting, { storyExemptIds: ['kid'] }).eligible);
        assert.isFalse(checkDeployable(waiting, { storyExemptIds: ['other'] }).eligible);
    });

    suite.test('培育：14 歲不行、15 歲可以', () => {
        const check = (age: number) => new NurtureService(new InMemoryRosterStore([born({ age })]), { currentSeason: () => 3 }).checkStart('kid');
        assert.isTrue(check(14).reasons.includes('child-underage'));
        assert.isTrue(check(15).eligible, check(15).reasons.join(','));
    });

    suite.test('沒有教官時的客卿備援不繞過年齡：14 歲入學鈕不亮、15 歲亮', async () => {
        for (const age of [14, 15]) {
            const roster = new InMemoryRosterStore([born({ age })]);
            const flow = new NurtureFlowController({ roster, nurture: new NurtureService(roster, { currentSeason: () => 3 }), loadMentorCards: async () => [], persist: async () => undefined } as never);
            flow.select('kid');
            await flow.loadDeck();
            assert.equals(age >= 15, flow.getView().enabled.btnStartNurture, `${age} 歲`);
        }
    });

    suite.test('培育畢業（直接或保留成績單定型）後還要念學府', () => {
        for (const keep of [false, true]) {
            const after = nurtureToGraduate(born(), keep);
            assert.isTrue(flagsOf(after).includes(NEEDS_ACADEMY_FLAG));
            assert.isFalse(eligible(after));
        }
    });

    suite.test('舊存檔的投靠少年（本來就能出戰）之後去培育，不補旗標、照舊能出戰', () => {
        const after = nurtureToGraduate(person({ youth: { enrollAge: 15, adultAge: 28 } }));
        assert.isFalse(flagsOf(after).includes(NEEDS_ACADEMY_FLAG));
        assert.isTrue(eligible(after));
    });

    suite.test('新開局的投靠少年：念完學府才能出戰', () => {
        const youth = buildStarterYouth(person({ id: 'zhao-yun', age: 28 }));
        assert.equals('not-graduated', checkDeployable(youth).reasons.join(','));
    });

    suite.test('學府名單：培育畢業待入學的、開局少主在；已念完或舊存檔畢業的不在', () => {
        const roster = [
            born({ id: 'waiting', graduationRating: 'B', hiddenFlags: [NEEDS_ACADEMY_FLAG] }),
            person({ id: 'lord', hiddenFlags: ['mystery-phase', 'seedling'] }),
            born({ id: 'done', graduationRating: 'A', hiddenFlags: [NEEDS_ACADEMY_FLAG], academyGradSettled: true }),
            born({ id: 'old', graduationRating: 'B' }),
        ];
        const academy = new AcademyFlowController({ roster: () => roster, nurtureBlockReasons: () => ['already-graduated'] } as never);
        assert.equals('waiting,lord', academy.enrollChildren().map((g) => g.id).join(','));
        assert.isFalse(academy.eligibility(academy.enrollChildren()[0]).blocked, '「已畢業」不該擋待入學的人');
    });

    return suite;
}
