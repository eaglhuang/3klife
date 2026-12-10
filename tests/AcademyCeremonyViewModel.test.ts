/**
 * AcademyCeremonyViewModel.test.ts — 結業典禮與外出／療養選單的純資料模型：
 * 評級與成績單一致、五維條比例、稱號、季內剩餘次數、去處與療養可否、文案 key 四語系齊全。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildAcademyCeremonyViewModel, buildGraduationCeremonyModel, ACADEMY_CEREMONY_STAT_LABEL_KEYS, ACADEMY_CEREMONY_TALENT_TITLE_KEY,
    ACADEMY_CEREMONY_SECTION_TITLE_KEYS, ACADEMY_CEREMONY_PRAYER_CLIPPED_KEY, AcademyCeremonyError,
} from '../assets/scripts/core/systems/nurture/AcademyCeremonyViewModel';
import { buildAcademyOutingMenuViewModel, ACADEMY_OUTING_DESTINATIONS, outingEventPlaceKeys } from '../assets/scripts/core/systems/nurture/AcademyOutingMenuViewModel';
import { academyGradeOf, academyRatingScore } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { settleAcademyGraduation, type AcademyGraduationSettleInput, type AcademyGraduationSettleResult } from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { tallyYearRing, tallyYearTrain } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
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

const KID = { id: 'k', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [] } as unknown as GeneralConfig;
const MENTORS = [{ id: 'm1', bond: 60, specialty: 'str' as const }];

function settled(stat = 150, extra: Partial<AcademyStateSnapshot> = {}, input: Partial<AcademyGraduationSettleInput> = {}): AcademyGraduationSettleResult {
    let t = createAcademySnapshot({
        worldSeed: 'cvm', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: stat, lea: stat, int: stat, pol: stat, cha: stat },
    });
    for (let i = 0; i < 6; i++) t = tallyYearTrain(t, 'str');
    t = tallyYearRing(t, 'str');
    t = { ...t, ...extra, learnedTactics: ['TAC_A'], learnedTraits: ['TRT_A'] };
    return settleAcademyGraduation(KID, t, { year: 1, prayerMentors: MENTORS, ...input });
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

    suite.test('典禮：評級與評價分沿用成績單規則（與 academyGradeOf、academyRatingScore 一致）', () => {
        const s = graduated();
        const vm = buildAcademyCeremonyViewModel(s, { careerClass: 'Scholar', startSeason: 1 });
        assert.equals(academyGradeOf(s.stats), vm.grade, '評級');
        assert.equals(academyRatingScore(s.stats), vm.ratingScore, '評價分');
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

    suite.test('結業結算模型：區塊依 祈禱→評級→師恩→因子 排列，編號 1～4，標題 key 對應', () => {
        const m = buildGraduationCeremonyModel(settled());
        assert.equals('prayer,rating,mentor,factors', m.sections.map((x) => x.id).join(','), '順序');
        assert.equals('1,2,3,4', m.sections.map((x) => x.order).join(','), '編號');
        for (const sec of m.sections) assert.equals(ACADEMY_CEREMONY_SECTION_TITLE_KEYS[sec.id], sec.titleKey, `${sec.id} 標題`);
        assert.equals('ui.academy.ceremony.title', m.titleKey, '總標題');
    });

    suite.test('結業結算模型：每區塊帶結算 steps 的 noteKey／noteArgs／applied', () => {
        const r = settled();
        const m = buildGraduationCeremonyModel(r);
        m.sections.forEach((sec, i) => {
            assert.equals(r.steps[i].noteKey, sec.noteKey, `${sec.id} noteKey`);
            assert.equals(r.steps[i].noteArgs.join('|'), sec.noteArgs.join('|'), `${sec.id} noteArgs`);
            assert.equals(r.steps[i].applied, sec.applied, `${sec.id} applied`);
        });
    });

    suite.test('結業結算模型：祈禱區塊前後五維與入帳增量對得上結算結果', () => {
        const r = settled();
        const sec = buildGraduationCeremonyModel(r).sections[0];
        assert.equals('prayer', sec.id);
        if (sec.id !== 'prayer') return;
        assert.isTrue(sec.hasResult, '有祈禱結果');
        assert.equals('str,lea,int,pol,cha', sec.rows.map((x) => x.key).join(','), '五維順序');
        for (const row of sec.rows) {
            assert.equals(r.prayer.statsBefore[row.key], row.before, `${row.key} before`);
            assert.equals(r.prayer.statsAfter[row.key], row.after, `${row.key} after`);
            assert.equals(row.after - row.before, row.gain, `${row.key} gain`);
        }
        assert.equals(sec.totalAfter - sec.totalBefore, sec.totalGain, '合計增量');
        assert.isTrue(sec.totalGain > 0, '祈禱有增量');
        assert.equals(r.prayer.result?.mainStat, sec.mainStat, '主祈願維度');
    });

    suite.test('結業結算模型：祈禱撞總量上限時列出被夾掉的量與說明鍵；沒撞則為 0 且無說明', () => {
        const free = buildGraduationCeremonyModel(settled(100)).sections[0];
        const capped = buildGraduationCeremonyModel(settled(400)).sections[0];
        if (free.id !== 'prayer' || capped.id !== 'prayer') throw new Error('第一區應為祈禱');
        assert.equals(0, free.clippedTotal, '低檔不夾');
        assert.equals(null, free.clippedNote, '低檔無說明');
        assert.isTrue(capped.clippedTotal > 0, '總量 2000 附近被夾');
        assert.equals(ACADEMY_CEREMONY_PRAYER_CLIPPED_KEY, capped.clippedNote?.key ?? '', '說明鍵');
        assert.equals(String(capped.clippedTotal), capped.clippedNote?.args[0] ?? '', '說明參數為夾掉合計');
        assert.equals(capped.rows.reduce((a, x) => a + x.clipped, 0), capped.clippedTotal, '合計等於各列加總');
    });

    suite.test('結業結算模型：期中未達標時評級區塊含扣分、扣分前分數與說明；達標無說明', () => {
        const miss = buildGraduationCeremonyModel(settled(200, { midtermMissed: true })).sections[1];
        const ok = buildGraduationCeremonyModel(settled(200, { midtermMissed: false })).sections[1];
        if (miss.id !== 'rating' || ok.id !== 'rating') throw new Error('第二區應為評級');
        assert.isTrue(miss.deduction > 0, '有扣分');
        assert.equals(miss.score + miss.deduction, miss.scoreBeforeDeduction, '扣分前分數');
        assert.equals('ui.academy.rating.midterm_penalty', miss.penaltyNote?.key ?? '', '說明鍵');
        assert.equals(String(miss.deduction), miss.penaltyNote?.args[0] ?? '', '說明參數');
        assert.equals(0, ok.deduction, '達標不扣');
        assert.equals(null, ok.penaltyNote, '達標無說明');
        assert.equals(ok.score, miss.scoreBeforeDeduction, '同五維下扣分前分數一致');
    });

    suite.test('結業結算模型：評級與總評對齊結算結果與結算後五維合計', () => {
        const r = settled(250);
        const m = buildGraduationCeremonyModel(r);
        const rating = m.sections[1];
        if (rating.id !== 'rating') throw new Error('第二區應為評級');
        assert.equals(r.rating.grade, rating.grade, '評級');
        assert.equals(r.rating.grade, m.grade, '總評');
        assert.equals(r.rating.score, rating.score, '分數');
        const sum = r.snapshot.stats.str + r.snapshot.stats.lea + r.snapshot.stats.int + r.snapshot.stats.pol + r.snapshot.stats.cha;
        assert.equals(sum, m.statTotal, '五維合計');
    });

    suite.test('結業結算模型：師恩區塊——給羈絆算出等級與加成，沒資料為 0 級且 hasGratitude=false', () => {
        const withBonds = buildGraduationCeremonyModel(settled(150, {}, { mentorBonds: { a: 80, b: 90, c: 100 } })).sections[2];
        const none = buildGraduationCeremonyModel(settled()).sections[2];
        if (withBonds.id !== 'mentor' || none.id !== 'mentor') throw new Error('第三區應為師恩');
        assert.equals('computed', withBonds.source, '重算');
        assert.isTrue(withBonds.level > 0 && withBonds.hasGratitude, '有師恩');
        assert.equals(3, withBonds.entries.length, '三位教官各一筆');
        assert.equals('none', none.source, '無資料');
        assert.equals(0, none.level, '0 級');
        assert.isFalse(none.hasGratitude, '無師恩');
    });

    suite.test('結業結算模型：因子區塊列出結業因子（顏色鍵、星數）；給父母資料才有傳承，沒給為空', () => {
        const base = buildGraduationCeremonyModel(settled()).sections[3];
        if (base.id !== 'factors') throw new Error('第四區應為因子');
        const r = settled();
        assert.equals((r.factors.graduation.graduationFactors ?? []).length, base.items.length, '因子數');
        for (const it of base.items) assert.equals(`ui.academy.ceremony.factor.color.${it.color}`, it.colorKey, `${it.key} 顏色鍵`);
        assert.isFalse(base.hasInheritance, '沒給傳承資料');
        assert.equals(0, base.inheritedGranted.length, '無傳承');
        const parent = [{ color: 'blue', key: 'str', stars: 5 }] as never;
        const inh = buildGraduationCeremonyModel(settled(150, {}, { inheritance: { rootSeedHex: 'seed', sources: [{ sourceId: 'p1', factors: parent }] } })).sections[3];
        if (inh.id !== 'factors') throw new Error('第四區應為因子');
        assert.isTrue(inh.hasInheritance, '有傳承結果');
        assert.equals(`ui.academy.ceremony.factor.color.${inh.inheritedGranted[0]?.color ?? 'blue'}`, inh.inheritedGranted[0]?.colorKey ?? '', '傳承顏色鍵');
    });

    suite.test('結業結算模型：同學年重入（祈禱已領）applied=false 並用 prayer_done 說明鍵', () => {
        const first = settled();
        const again = settleAcademyGraduation(KID, { ...first.snapshot, graduated: false }, { year: 1, prayerMentors: MENTORS });
        const sec = buildGraduationCeremonyModel(again).sections[0];
        assert.equals(false, sec.applied, '未重領');
        assert.equals('ui.academy.settle.prayer_done', sec.noteKey, '說明鍵');
    });

    suite.test('結業結算模型：不改輸入；steps 缺步驟時拋錯；按 steps order 重排', () => {
        const r = settled();
        const before = JSON.stringify(r);
        buildGraduationCeremonyModel(r);
        assert.equals(before, JSON.stringify(r), '輸入未被改動');
        const broken = { ...r, steps: r.steps.filter((x) => x.id !== 'mentor') };
        assert.throws(() => buildGraduationCeremonyModel(broken), '缺師恩步驟');
        const swapped = { ...r, steps: r.steps.map((x) => (x.id === 'prayer' ? { ...x, order: 9 } : x)) };
        assert.equals('rating,mentor,factors,prayer', buildGraduationCeremonyModel(swapped).sections.map((x) => x.id).join(','), '依 order 重排');
        assert.isTrue(new AcademyCeremonyError('x') instanceof Error, '錯誤型別');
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
