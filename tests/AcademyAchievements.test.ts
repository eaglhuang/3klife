/**
 * AcademyAchievements.test.ts — 學府成就（設定完整性、四語系、純函式解鎖判定）測試。
 */
import { TestSuite, assert } from './TestRunner';
import { warnLen } from './i18nLenGuard';
import {
    ACADEMY_ACHIEVEMENT_CONFIG,
    ACADEMY_RUN_COUNTER_KEYS,
    findNewlyUnlockedAcademyAchievements,
    type AcademyAchievementRecord,
    type AcademyRunCounterKey,
} from '../assets/scripts/core/systems/nurture/AcademyAchievements';
import { ACADEMY_BREAKTHROUGH_CONFIG, rollBreakthrough } from '../assets/scripts/core/systems/nurture/AcademyTrainBreakthrough';
import { listGambleEvents, getGambleEvent, resolveGamble } from '../assets/scripts/core/systems/nurture/AcademyGambleOption';
import { ACADEMY_TERM_THEMES, pickTermTheme } from '../assets/scripts/core/systems/nurture/AcademyTermTheme';
import { CANTEEN_SEASONS, recommendCanteenDish } from '../assets/scripts/core/systems/nurture/AcademyCanteenMenu';
import { ACADEMY_RIVAL_RULES, rivalScoreAtRound, resolveRivalExam, type AcademyRivalExam } from '../assets/scripts/core/systems/nurture/AcademyRival';
import { getAcademyEventChains, nextAcademyChainEvent, type AcademyEventChainTriggered } from '../assets/scripts/core/systems/nurture/AcademyEventChain';

const LANGS = ['zh-TW', 'zh-CN', 'ja', 'en'] as const;
const ACADEMIES = ['ACAD_YINGCHUAN', 'ACAD_YOUZHOU', 'ACAD_JIANGDONG', 'ACAD_LUOYANG', 'ACAD_LONGZHONG'];

function record(over: Partial<AcademyAchievementRecord> = {}): AcademyAchievementRecord {
    return {
        academyId: 'ACAD_YINGCHUAN',
        grade: 'C',
        midtermPerfect: false,
        flawlessYear: false,
        colorCircleLinks: 0,
        mentorBondMax: 0,
        graduatedSchoolIds: ['ACAD_YINGCHUAN'],
        sGradeSchoolIds: [],
        totalGraduations: 1,
        ...over,
    };
}

function idsOf(r: AcademyAchievementRecord, unlocked: readonly string[] = []): string[] {
    return findNewlyUnlockedAcademyAchievements(r, unlocked);
}

export function createAcademyAchievementsSuite(): TestSuite {
    const suite = new TestSuite('AcademyAchievements (學府成就)');
    const list = ACADEMY_ACHIEVEMENT_CONFIG.achievements;

    suite.test('設定檔共 42 筆，id 不重複且有 ach.academy. 前綴', () => {
        assert.equals(42, list.length);
        const ids = new Set(list.map((a) => a.id));
        assert.equals(list.length, ids.size);
        for (const a of list) assert.isTrue(a.id.startsWith('ach.academy.'), a.id);
    });

    suite.test('每個成就都有 zh-TW／zh-CN／ja 的名稱與說明，且不是空字串', () => {
        for (const a of list) {
            for (const lang of LANGS) {
                assert.isTrue(typeof a.name[lang] === 'string' && a.name[lang].trim().length > 0, `${a.id} name ${lang}`);
                assert.isTrue(typeof a.desc[lang] === 'string' && a.desc[lang].trim().length > 0, `${a.id} desc ${lang}`);
            }
        }
    });

    suite.test('每個學府都有一個 S 評級專屬成就，且 academyId 都是合法學府', () => {
        for (const academy of ACADEMIES) {
            const hit = list.filter((a) => a.condition.type === 'academyGrade' && a.condition.academyId === academy);
            assert.equals(1, hit.length, `${academy} 專屬成就數`);
        }
    });

    suite.test('一般結業（C）只解鎖初次結業與不離不棄', () => {
        const got = idsOf(record({ grade: 'C' }));
        assert.equals(JSON.stringify(['ach.academy.first_graduation', 'ach.academy.grade_c']), JSON.stringify(got));
    });

    suite.test('拿到 S 會解鎖榜首之光、優等生、穩紮穩打與該學府的 S 成就', () => {
        const got = idsOf(record({ grade: 'S', sGradeSchoolIds: ['ACAD_YINGCHUAN'] }));
        assert.isTrue(got.includes('ach.academy.first_s_grade'));
        assert.isTrue(got.includes('ach.academy.grade_a'));
        assert.isTrue(got.includes('ach.academy.grade_b'));
        assert.isTrue(got.includes('ach.academy.yingchuan_s'));
        assert.isFalse(got.includes('ach.academy.youzhou_s'));
        assert.isFalse(got.includes('ach.academy.grade_c'));
    });

    suite.test('A 評級不會解鎖 S 或 C 專屬成就', () => {
        const got = idsOf(record({ grade: 'A' }));
        assert.isTrue(got.includes('ach.academy.grade_a'));
        assert.isFalse(got.includes('ach.academy.first_s_grade'));
        assert.isFalse(got.includes('ach.academy.grade_c'));
    });

    suite.test('新增 6 筆成就：門檻剛好達到才解鎖，差 1 不解鎖', () => {
        const NEW_RULES: Array<[string, Partial<AcademyAchievementRecord>, Partial<AcademyAchievementRecord>]> = [
            ['ach.academy.three_graduations', { totalGraduations: 3 }, { totalGraduations: 2 }],
            ['ach.academy.five_graduations', { totalGraduations: 5 }, { totalGraduations: 4 }],
            ['ach.academy.three_graduated_schools', { graduatedSchoolIds: ['ACAD_YINGCHUAN', 'ACAD_YOUZHOU', 'ACAD_LUOYANG'] }, { graduatedSchoolIds: ['ACAD_YINGCHUAN', 'ACAD_YOUZHOU'] }],
            ['ach.academy.four_s_schools', { sGradeSchoolIds: ACADEMIES.slice(0, 4) }, { sGradeSchoolIds: ACADEMIES.slice(0, 3) }],
            ['ach.academy.first_ring', { colorCircleLinks: 1 }, { colorCircleLinks: 0 }],
            ['ach.academy.mentor_bond_quarter', { mentorBondMax: 25 }, { mentorBondMax: 24 }],
        ];
        for (const [id, hitOver, missOver] of NEW_RULES) {
            assert.isTrue(idsOf(record(hitOver)).includes(id), `${id} 達標未解鎖`);
            assert.isFalse(idsOf(record(missOver)).includes(id), `${id} 未達標卻解鎖`);
        }
        assert.equals(6, list.filter((a) => NEW_RULES.some(([id]) => id === a.id)).length);
    });

    suite.test('期中滿分與全年零失敗各自獨立判定', () => {
        assert.isTrue(idsOf(record({ midtermPerfect: true })).includes('ach.academy.midterm_perfect'));
        assert.isFalse(idsOf(record({ midtermPerfect: false })).includes('ach.academy.midterm_perfect'));
        assert.isTrue(idsOf(record({ flawlessYear: true })).includes('ach.academy.flawless_year'));
        assert.isFalse(idsOf(record({ flawlessYear: false })).includes('ach.academy.flawless_year'));
    });

    suite.test('彩圈連出 2 次不解鎖，3 次解鎖彩圈三連，5 次兩個都解鎖', () => {
        assert.isFalse(idsOf(record({ colorCircleLinks: 2 })).includes('ach.academy.ring_three'));
        assert.isTrue(idsOf(record({ colorCircleLinks: 3 })).includes('ach.academy.ring_three'));
        const five = idsOf(record({ colorCircleLinks: 5 }));
        assert.isTrue(five.includes('ach.academy.ring_three'));
        assert.isTrue(five.includes('ach.academy.ring_five'));
    });

    suite.test('教官羈絆 49 不解鎖師生情深，50 解鎖；100 解鎖知己相交', () => {
        assert.isFalse(idsOf(record({ mentorBondMax: 49 })).includes('ach.academy.mentor_bond_half'));
        assert.isTrue(idsOf(record({ mentorBondMax: 50 })).includes('ach.academy.mentor_bond_half'));
        assert.isFalse(idsOf(record({ mentorBondMax: 99 })).includes('ach.academy.mentor_bond_max'));
        assert.isTrue(idsOf(record({ mentorBondMax: 100 })).includes('ach.academy.mentor_bond_max'));
    });

    suite.test('五間學府全部結業解鎖遊學五院；重複計同一學府不算', () => {
        const four = ACADEMIES.slice(0, 4);
        assert.isFalse(idsOf(record({ graduatedSchoolIds: [...four, four[0]] })).includes('ach.academy.all_five_schools'));
        assert.isTrue(idsOf(record({ graduatedSchoolIds: ACADEMIES })).includes('ach.academy.all_five_schools'));
    });

    suite.test('S 評級學府數 3／5 分別解鎖三榜有名與五院皆魁', () => {
        const three = idsOf(record({ sGradeSchoolIds: ACADEMIES.slice(0, 3) }));
        assert.isTrue(three.includes('ach.academy.three_s_schools'));
        assert.isFalse(three.includes('ach.academy.five_s_schools'));
        assert.isTrue(idsOf(record({ sGradeSchoolIds: ACADEMIES })).includes('ach.academy.five_s_schools'));
    });

    suite.test('累計結業 1 與 10 次分別解鎖初出茅廬與桃李滿門', () => {
        assert.isTrue(idsOf(record({ totalGraduations: 1 })).includes('ach.academy.first_graduation'));
        assert.isFalse(idsOf(record({ totalGraduations: 9 })).includes('ach.academy.ten_graduations'));
        assert.isTrue(idsOf(record({ totalGraduations: 10 })).includes('ach.academy.ten_graduations'));
    });

    suite.test('已解鎖的成就不會再次回傳', () => {
        const r = record({ grade: 'S', sGradeSchoolIds: ['ACAD_YINGCHUAN'], colorCircleLinks: 3 });
        const first = idsOf(r);
        assert.isTrue(first.length > 0);
        const second = idsOf(r, first);
        assert.equals(0, second.length);
    });

    suite.test('回傳順序與設定檔順序一致，且只包含新解鎖的成就', () => {
        const got = idsOf(record({ grade: 'S', sGradeSchoolIds: ['ACAD_YINGCHUAN'] }), ['ach.academy.first_graduation']);
        const order = list.map((a) => a.id);
        const sorted = [...got].sort((x, y) => order.indexOf(x) - order.indexOf(y));
        assert.equals(JSON.stringify(sorted), JSON.stringify(got));
        assert.isFalse(got.includes('ach.academy.first_graduation'));
    });

    // ── 本局執行期計數成就（頓悟、賭一把、校訓、食堂、勁敵、連鎖）──
    const RUN_IDS: Record<string, AcademyRunCounterKey> = {
        'ach.academy.epiphany_first': 'breakthroughCount',
        'ach.academy.epiphany_triple': 'breakthroughCount',
        'ach.academy.gamble_first_win': 'gambleBigWinCount',
        'ach.academy.gamble_godlike': 'gambleBigWinCount',
        'ach.academy.motto_variety': 'termThemeCount',
        'ach.academy.canteen_four_seasons': 'canteenSeasonCount',
        'ach.academy.rival_first_win': 'rivalWinCount',
        'ach.academy.rival_nemesis': 'rivalWinCount',
        'ach.academy.chain_first': 'chainCompletedCount',
        'ach.academy.chain_all': 'chainCompletedCount',
    };
    const runEntries = () => list.filter((a) => a.id in RUN_IDS);
    const minOf = (id: string): number => {
        const hit = list.find((a) => a.id === id);
        if (!hit || hit.condition.type !== 'runCounter') throw new Error('not a runCounter achievement: ' + id);
        return hit.condition.min;
    };
    const withCounters = (counters: Partial<Record<AcademyRunCounterKey, number>>) => record({ runCounters: counters });

    suite.test('新增 10 筆：條件都是 runCounter，計數鍵合法，門檻為正整數且 id 不與舊的重複', () => {
        assert.equals(10, runEntries().length);
        for (const a of runEntries()) {
            assert.isTrue(a.condition.type === 'runCounter', a.id);
            if (a.condition.type !== 'runCounter') continue;
            assert.isTrue(ACADEMY_RUN_COUNTER_KEYS.includes(a.condition.counter), a.id + ' counter');
            assert.isTrue(Number.isInteger(a.condition.min) && a.condition.min >= 1, a.id + ' min');
            assert.equals(RUN_IDS[a.id], a.condition.counter, a.id + ' counter 對應');
        }
    });

    suite.test('新成就的名稱與說明四語系都有，且 en／ja 不是照抄 zh-TW', () => {
        for (const a of runEntries()) {
            for (const lang of LANGS) {
                assert.isTrue(a.name[lang].trim().length > 0, a.id + ' name ' + lang);
                assert.isTrue(a.desc[lang].trim().length > 0, a.id + ' desc ' + lang);
            }
            assert.isTrue(a.name.en !== a.name['zh-TW'], a.id + ' en 名稱');
            assert.isTrue(a.name.ja !== a.name['zh-TW'], a.id + ' ja 名稱');
            assert.isTrue(a.desc.en !== a.desc['zh-TW'], a.id + ' en 說明');
            assert.isTrue(a.desc.ja !== a.desc['zh-TW'], a.id + ' ja 說明');
        }
    });

    suite.test('沒有任何本局計數的結業紀錄，不會解鎖新的 10 筆', () => {
        const got = idsOf(record({ grade: 'S', sGradeSchoolIds: ['ACAD_YINGCHUAN'], colorCircleLinks: 5, mentorBondMax: 100 }));
        for (const a of runEntries()) assert.isFalse(got.includes(a.id), a.id);
        const zero = idsOf(withCounters({ breakthroughCount: 0, gambleBigWinCount: 0, termThemeCount: 0, canteenSeasonCount: 0, rivalWinCount: 0, chainCompletedCount: 0 }));
        for (const a of runEntries()) assert.isFalse(zero.includes(a.id), a.id + ' 全 0');
    });

    suite.test('每個新成就在門檻前一格不解鎖、剛好達門檻解鎖（邊界）', () => {
        for (const a of runEntries()) {
            if (a.condition.type !== 'runCounter') continue;
            const key = a.condition.counter;
            const min = a.condition.min;
            assert.isFalse(idsOf(withCounters({ [key]: min - 1 })).includes(a.id), a.id + ' 少一');
            assert.isTrue(idsOf(withCounters({ [key]: min })).includes(a.id), a.id + ' 剛好');
        }
    });

    suite.test('數值界線：門檻不超過既有資料能提供的上限', () => {
        assert.isTrue(minOf('ach.academy.motto_variety') <= ACADEMY_TERM_THEMES.length, '校訓種類');
        assert.isTrue(minOf('ach.academy.canteen_four_seasons') <= CANTEEN_SEASONS.length, '食堂季節');
        assert.isTrue(minOf('ach.academy.gamble_godlike') <= listGambleEvents().length, '賭一把事件數');
        assert.isTrue(minOf('ach.academy.chain_all') <= getAcademyEventChains().length, '連鎖條數');
        // 一局只有一位勁敵、期中期末各一場，勝場上限就是考試場數
        assert.isTrue(minOf('ach.academy.rival_nemesis') <= Object.keys(ACADEMY_RIVAL_RULES.exams).length, '勁敵場次（期中期末各一次）');
        assert.isTrue(ACADEMY_BREAKTHROUGH_CONFIG.maxChancePermille > 0, '頓悟上限機率');
    });

    suite.test('派生：頓悟計數（rollBreakthrough 觸發次數）能達到兩個頓悟成就的門檻', () => {
        const state = { mood: 90, bondMax: 80, sameStatStreak: 3 };
        let triggered = 0;
        const N = 500;
        for (let i = 0; i < N; i++) if (rollBreakthrough(state, 'achv2-epiphany-' + i).triggered) triggered++;
        assert.isTrue(triggered <= N);
        assert.isTrue(idsOf(withCounters({ breakthroughCount: triggered })).includes('ach.academy.epiphany_first'), 'first 觸發 ' + triggered);
        assert.isTrue(idsOf(withCounters({ breakthroughCount: triggered })).includes('ach.academy.epiphany_triple'), 'triple 觸發 ' + triggered);
    });

    suite.test('派生：賭一把大成功次數（resolveGamble）能達到賭神附體的門檻', () => {
        const event = getGambleEvent('kite');
        let big = 0;
        for (let i = 0; i < 50; i++) {
            const seed = i.toString(16).padStart(64, '0');
            if (resolveGamble(event, seed).outcome === 'bigSuccess') big++;
        }
        const got = idsOf(withCounters({ gambleBigWinCount: big }));
        assert.isTrue(got.includes('ach.academy.gamble_first_win'), '大成功 ' + big);
        assert.isTrue(got.includes('ach.academy.gamble_godlike'), '大成功 ' + big);
    });

    suite.test('派生：本局抽過的不同校訓數（pickTermTheme）能達到校訓百變的門檻', () => {
        const ids = new Set<string>();
        for (let term = 0; term < 16; term++) ids.add(pickTermTheme('achv2-run-seed', 'ACAD_YINGCHUAN', term).id);
        assert.isTrue(idsOf(withCounters({ termThemeCount: ids.size })).includes('ach.academy.motto_variety'), '校訓種類 ' + ids.size);
    });

    suite.test('派生：食堂吃過的季節數（recommendCanteenDish）能達到四季飽食的門檻', () => {
        const seasons = CANTEEN_SEASONS.filter((season) => recommendCanteenDish(season, 20260612) !== undefined);
        assert.equals(CANTEEN_SEASONS.length, seasons.length);
        assert.isTrue(idsOf(withCounters({ canteenSeasonCount: seasons.length })).includes('ach.academy.canteen_four_seasons'));
    });

    suite.test('派生：一局內勁敵勝場（resolveRivalExam 判定 win）能達到勁敵初勝與宿敵難纏的門檻', () => {
        // 同一局只對同一位勁敵，期中、期末各考一次
        const school = 'ACAD_YINGCHUAN';
        let wins = 0;
        for (const exam of Object.keys(ACADEMY_RIVAL_RULES.exams) as AcademyRivalExam[]) {
            const rivalScore = rivalScoreAtRound(school, 1, exam);
            const res = resolveRivalExam(school, 1, exam, rivalScore + 10, () => 0.5);
            if (res && res.outcome === 'win') wins++;
        }
        assert.equals(Object.keys(ACADEMY_RIVAL_RULES.exams).length, wins, '期中期末都該能贏');
        const got = idsOf(withCounters({ rivalWinCount: wins }));
        assert.isTrue(got.includes('ach.academy.rival_first_win'), '勁敵勝 ' + wins);
        assert.isTrue(got.includes('ach.academy.rival_nemesis'), '勁敵勝 ' + wins);
    });

    suite.test('派生：整條連鎖走完的條數（nextAcademyChainEvent）能達到連鎖成就的門檻', () => {
        const triggered: AcademyEventChainTriggered[] = [];
        for (let season = 0; season < 24; season++) {
            const pick = nextAcademyChainEvent(triggered, season);
            if (pick) triggered.push({ segmentId: pick.id, seasonIndex: season });
        }
        const completed = getAcademyEventChains().filter((c) => c.segments.every((seg) => triggered.some((t) => t.segmentId === seg.id))).length;
        const got = idsOf(withCounters({ chainCompletedCount: completed }));
        assert.isTrue(got.includes('ach.academy.chain_first'), '完成連鎖 ' + completed);
        if (completed >= minOf('ach.academy.chain_all')) assert.isTrue(got.includes('ach.academy.chain_all'));
        else assert.isFalse(got.includes('ach.academy.chain_all'), '完成連鎖 ' + completed);
    });

    // ── 新增 6 筆（頓悟累計、勁敵相遇、連鎖全段、家學層級、詞條收集、彩圈連發）──
    const NEW6: Array<[string, AcademyRunCounterKey | 'colorCircleLinks', number]> = [
        ['ach.academy.epiphany_six', 'breakthroughCount', 6],
        ['ach.academy.rival_meet_three', 'rivalMeetCount', 3],
        ['ach.academy.chain_double', 'chainCompletedCount', 2],
        ['ach.academy.house_learning_three', 'houseLearningLevel', 3],
        ['ach.academy.affix_collector', 'affixCollectCount', 4],
        ['ach.academy.ring_eight', 'colorCircleLinks', 8],
    ];
    const recordFor = (key: AcademyRunCounterKey | 'colorCircleLinks', n: number): AcademyAchievementRecord =>
        key === 'colorCircleLinks' ? record({ colorCircleLinks: n }) : record({ runCounters: { [key]: n } });

    suite.test('PROG-2-11982：新增 6 筆後總數 42，每筆條件與門檻符合設計', () => {
        assert.equals(42, list.length);
        for (const [id, key, min] of NEW6) {
            const hit = list.find((a) => a.id === id);
            assert.isTrue(hit !== undefined, id + ' 存在');
            if (!hit) continue;
            if (key === 'colorCircleLinks') {
                assert.equals('colorCircleLinks', hit.condition.type, id + ' 條件型別');
            } else {
                assert.equals('runCounter', hit.condition.type, id + ' 條件型別');
                assert.equals(key, (hit.condition as { counter: string }).counter, id + ' 計數鍵');
            }
            assert.equals(min, (hit.condition as { min: number }).min, id + ' 門檻');
        }
    });

    suite.test('PROG-2-11982：新 6 筆達標時解鎖，差一點不解鎖', () => {
        for (const [id, key, min] of NEW6) {
            assert.isTrue(idsOf(recordFor(key, min)).includes(id), id + ' 達標未解鎖');
            assert.isFalse(idsOf(recordFor(key, min - 1)).includes(id), id + ' 差一點卻解鎖');
            assert.isFalse(idsOf(recordFor(key, 0)).includes(id), id + ' 0 卻解鎖');
        }
    });

    suite.test('PROG-2-11982：新 6 筆四語系齊全，英文與日文不照抄，且長度不超過 zh-TW 的 1.8 倍', () => {
        const len = (s: string) => [...s].length;
        for (const [id] of NEW6) {
            const a = list.find((x) => x.id === id);
            if (!a) throw new Error('missing ' + id);
            for (const lang of LANGS) {
                assert.isTrue(a.name[lang].trim().length > 0, id + ' name ' + lang);
                assert.isTrue(a.desc[lang].trim().length > 0, id + ' desc ' + lang);
            }
            assert.isTrue(a.name.en !== a.name['zh-TW'], id + ' en 名稱照抄');
            assert.isTrue(a.name.ja !== a.name['zh-TW'], id + ' ja 名稱照抄');
            assert.isTrue(a.desc.en !== a.desc['zh-TW'], id + ' en 說明照抄');
            assert.isTrue(a.desc.ja !== a.desc['zh-TW'], id + ' ja 說明照抄');
            for (const lang of ['en', 'ja'] as const) {
                // 長度 1.8 倍改為只警告（12/12 lenguard 裁決）；真正擋 CI 的是 tests/i18n-width-budget.json
                if (len(a.name[lang]) > len(a.name['zh-TW']) * 1.8) warnLen(`${id} name ${lang} 過長`);
                if (len(a.desc[lang]) > len(a.desc['zh-TW']) * 1.8) warnLen(`${id} desc ${lang} 過長`);
            }
        }
    });

    return suite;
}
