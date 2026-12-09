/**
 * AcademyCeremonyViewModel.test.ts — 結業典禮與外出／療養選單的純資料模型：
 * 評級與成績單一致、五維條比例、稱號、季內剩餘次數、去處與療養可否、文案 key 四語系齊全。
 */
import { assert, TestSuite } from './TestRunner';
import { buildAcademyCeremonyViewModel, ACADEMY_CEREMONY_STAT_LABEL_KEYS, ACADEMY_CEREMONY_TALENT_TITLE_KEY } from '../assets/scripts/core/systems/nurture/AcademyCeremonyViewModel';
import { buildAcademyOutingMenuViewModel, ACADEMY_OUTING_DESTINATIONS, outingEventPlaceKeys } from '../assets/scripts/core/systems/nurture/AcademyOutingMenuViewModel';
import { academyGradeOf } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { computeRatingScore } from '../assets/scripts/core/systems/NurtureSystem';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, ACADEMY_STAT_CAP, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 300, lea: 260, int: 420, pol: 180, cha: 90 },
    });
}

function graduated(turn = 36): AcademyStateSnapshot {
    const s = fresh();
    s.graduated = true;
    s.currentTurn = turn;
    return s;
}

const LANGS: Array<[string, Record<string, unknown>]> = [
    ['zh-TW', zhTW as Record<string, unknown>],
    ['zh-CN', zhCN as Record<string, unknown>],
    ['en', en as Record<string, unknown>],
    ['ja', ja as Record<string, unknown>],
];

export function createAcademyCeremonyViewModelSuite(): TestSuite {
    const suite = new TestSuite('AcademyCeremonyViewModel (結業典禮與外出選單純模型)');

    suite.test('典禮：未結業拋錯，結業後才能建立', () => {
        assert.throws(() => buildAcademyCeremonyViewModel(fresh()), '未結業不能開典禮');
        assert.doesNotThrow(() => buildAcademyCeremonyViewModel(graduated()), '結業後可開典禮');
    });

    suite.test('典禮：評級與評價分沿用成績單規則（與 academyGradeOf、computeRatingScore 一致）', () => {
        const s = graduated();
        const vm = buildAcademyCeremonyViewModel(s, { careerClass: 'Scholar', startSeason: 1 });
        assert.equals(academyGradeOf(s.stats), vm.grade, '評級');
        assert.equals(computeRatingScore(s.stats), vm.ratingScore, '評價分');
        assert.equals(vm.grade, vm.reportCard.grade, '與成績單評級相同');
        assert.equals(s.stats.str + s.stats.lea + s.stats.int + s.stats.pol + s.stats.cha, vm.statTotal, '五維合計');
    });

    suite.test('典禮：五維條依序排列，比例為數值除以屬性上限並夾在 0～1', () => {
        const vm = buildAcademyCeremonyViewModel(graduated());
        assert.equals(5, vm.stats.length, '五列');
        const keys = vm.stats.map((r) => r.key).join(',');
        assert.equals('str,lea,int,pol,cha', keys, '順序');
        for (const row of vm.stats) {
            assert.equals(ACADEMY_CEREMONY_STAT_LABEL_KEYS[row.key], row.labelKey, `${row.key} 文案 key`);
            assert.inRange(row.ratio, 0, 1, `${row.key} 比例在範圍內`);
            assert.isTrue(Math.abs(row.ratio - row.value / ACADEMY_STAT_CAP) < 1e-9, `${row.key} 比例正確`);
        }
    });

    suite.test('典禮：沒有天賦覺醒沒有稱號；覺醒過才有「才高」稱號', () => {
        const plain = buildAcademyCeremonyViewModel(graduated());
        assert.isTrue(plain.honorTitleKey === null, '無覺醒無稱號');
        const s = graduated();
        s.talentAwaken = { awakened: true, awakenings: 1, level: 1 };
        const awakened = buildAcademyCeremonyViewModel(s);
        assert.equals(ACADEMY_CEREMONY_TALENT_TITLE_KEY, awakened.honorTitleKey ?? '', '覺醒稱號');
    });

    suite.test('典禮：一行簡述參數為評級與五維合計', () => {
        const vm = buildAcademyCeremonyViewModel(graduated());
        assert.equals('ui.academy.ceremony.summary', vm.summary.key, 'key');
        assert.equals(vm.grade, vm.summary.args[0], '評級參數');
        assert.equals(String(vm.statTotal), vm.summary.args[1], '合計參數');
    });

    suite.test('外出：本季第一次可出遊，剩餘 1 次，四個去處齊全，與教官同行需羈絆', () => {
        const s = fresh();
        s.currentTurn = 1;
        const vm = buildAcademyOutingMenuViewModel(s);
        assert.equals(1, vm.seasonIndex, '春季');
        assert.equals(1, vm.seasonOutingLeft, '剩 1 次');
        assert.isTrue(vm.outingEnabled, '可出遊');
        assert.equals(4, vm.destinations.length, '四個去處');
        const tutor = vm.destinations.find((d) => d.id === 'tutor');
        assert.isTrue(tutor !== undefined && !tutor.enabled, '沒羈絆時與教官同行停用');
        assert.equals('ui.academy.outingmenu.reason.tutorBond', tutor?.disabledReasonKey ?? '', '停用原因');
        assert.isTrue(vm.destinations.filter((d) => d.id !== 'tutor').every((d) => d.enabled), '其他去處可選');
        const withBond = buildAcademyOutingMenuViewModel(s, { tutorBondUnlocked: true });
        assert.isTrue(withBond.destinations.every((d) => d.enabled), '羈絆達標後全部可選');
    });

    suite.test('外出：本季已用完則全部停用，換到下一季又可出遊', () => {
        const s = fresh();
        s.currentTurn = 1;
        s.outingUsedSeasons = [1];
        const used = buildAcademyOutingMenuViewModel(s, { tutorBondUnlocked: true });
        assert.equals(0, used.seasonOutingLeft, '本季剩 0');
        assert.isFalse(used.outingEnabled, '不可出遊');
        assert.isTrue(used.destinations.every((d) => !d.enabled), '去處全停用');
        assert.equals('ui.academy.outingmenu.reason.seasonLimit', used.outingDisabledReasonKey ?? '', '季內上限原因');
        s.currentTurn = 10;
        const nextSeason = buildAcademyOutingMenuViewModel(s);
        assert.equals(2, nextSeason.seasonIndex, '夏季');
        assert.equals(1, nextSeason.seasonOutingLeft, '夏季又有 1 次');
    });

    suite.test('外出：去處的 placeKey 都存在於 academy-outing-events.json', () => {
        const known = outingEventPlaceKeys();
        for (const d of ACADEMY_OUTING_DESTINATIONS) {
            assert.isTrue(known.indexOf(d.placeKey) >= 0, `${d.id} 的 placeKey ${d.placeKey} 在事件表內`);
        }
    });

    suite.test('療養：沒有負面狀態不可選，有負面狀態才可選並列出將清除的狀態', () => {
        const s = fresh();
        const none = buildAcademyOutingMenuViewModel(s);
        assert.isFalse(none.recuperate.enabled, '無負面不可療養');
        assert.equals('ui.academy.outingmenu.reason.noNegative', none.recuperate.disabledReasonKey ?? '', '原因');
        s.negativeStatuses = ['心浮氣躁'];
        const has = buildAcademyOutingMenuViewModel(s);
        assert.isTrue(has.recuperate.enabled, '有負面可療養');
        assert.equals('心浮氣躁', has.recuperate.negativeStatuses.join(','), '清除清單');
        assert.isTrue(has.recuperate.disabledReasonKey === null, '可選時無原因');
    });

    suite.test('四語系：典禮與外出選單用到的 i18n key 每個語系都有', () => {
        const keys = [
            'ui.academy.ceremony.title',
            'ui.academy.ceremony.summary',
            'ui.academy.ceremony.title.talent',
            ...Object.values(ACADEMY_CEREMONY_STAT_LABEL_KEYS),
            'ui.academy.outingmenu.seasonLeft',
            'ui.academy.outingmenu.reason.seasonLimit',
            'ui.academy.outingmenu.reason.noNegative',
            'ui.academy.outingmenu.reason.tutorBond',
            ...ACADEMY_OUTING_DESTINATIONS.flatMap((d) => [d.nameKey, d.descKey, d.placeKey]),
        ];
        for (const [lang, table] of LANGS) {
            for (const k of keys) {
                assert.isTrue(typeof table[k] === 'string' && (table[k] as string).length > 0, `${lang} 缺 ${k}`);
            }
        }
    });

    return suite;
}
