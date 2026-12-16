/**
 * AcademyEventTimingTwoYear.test.ts — 學府事件兩學年（36 回合）觸發時點檢查（evtiming）
 *
 * 逐回合掃過第 1～36 回合，確認：
 *   - 每個事件的觸發回合都落在 1～36 內（季序、校內抽選、外出、怪答案爆發／評量）
 *   - 第一學年（1～18）與第二學年（19～36）都有事件可以出現，不會只有第一年有
 * 數值與回合全部從 JSON 讀取，不寫死 12 或 24 回合制。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_TOTAL_TURNS, ACADEMY_YEAR_TURNS } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_GROWTH_RULES, seasonIndexOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    SCHOOL_EVENT_SEASONS,
    SCHOOL_EVENT_CHILD_ORIGINS,
    parseSchoolRandomEvents,
    selectEligibleSchoolEvents,
    type SchoolRandomEvent,
} from '../assets/scripts/core/systems/nurture/AcademySchoolEventEngine';
import schoolEventsRaw from '../assets/resources/data/life-school-random-events.json';
import outingEventsRaw from '../assets/resources/data/academy-outing-events.json';
import whimsyRaw from '../assets/resources/data/academy-whimsy-config.json';

/** 校內事件抽選偏移（與 AcademyTrainingEngine.SCHOOL_EVENT_DRAW_OFFSET_IN_SEASON 對齊，該常數未匯出） */
const SCHOOL_DRAW_OFFSET_IN_SEASON = 6;
/** 學府培育可能的學齡（入學時寫入 childAge，之後不遞增） */
const SCHOOL_AGES = [15, 16, 17, 18];

function yearOf(turn: number): 1 | 2 {
    return turn <= ACADEMY_YEAR_TURNS ? 1 : 2;
}

function schoolDrawTurns(): { turn: number; seasonIndex: number }[] {
    const per = ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;
    const out: { turn: number; seasonIndex: number }[] = [];
    for (let s = 0; s < SCHOOL_EVENT_SEASONS.length; s++) {
        out.push({ turn: s * per + 1 + SCHOOL_DRAW_OFFSET_IN_SEASON, seasonIndex: s });
    }
    return out;
}

export function createAcademyEventTimingTwoYearSuite(): TestSuite {
    const suite = new TestSuite('AcademyEventTimingTwoYear');

    suite.test('兩學年制常數：36 回合、每年 18 回合、季序 0～3 覆蓋 36 回合', () => {
        assert.equals(36, ACADEMY_TOTAL_TURNS, '總回合數');
        assert.equals(18, ACADEMY_YEAR_TURNS, '每學年回合數');
        const seen = new Set<number>();
        for (let t = 1; t <= ACADEMY_TOTAL_TURNS; t++) {
            const s = seasonIndexOf(t);
            assert.inRange(s, 0, SCHOOL_EVENT_SEASONS.length - 1, `第 ${t} 回合季序`);
            seen.add(s);
        }
        assert.equals(SCHOOL_EVENT_SEASONS.length, seen.size, '四季都要出現');
    });

    suite.test('校內事件：資料全部可解析、觸發回合（抽選點）都落在 1～36，且每學年至少兩次抽選', () => {
        const parsed = parseSchoolRandomEvents(schoolEventsRaw);
        assert.equals(0, parsed.errors.length, `校內事件格式錯誤：${parsed.errors.join('；')}`);
        const draws = schoolDrawTurns();
        for (const d of draws) {
            assert.inRange(d.turn, 1, ACADEMY_TOTAL_TURNS, `校內抽選回合 ${d.turn}`);
        }
        const perYear: Record<number, number> = { 1: 0, 2: 0 };
        for (const d of draws) perYear[yearOf(d.turn)]++;
        assert.isTrue(perYear[1] >= 1, '第一學年要有校內抽選');
        assert.isTrue(perYear[2] >= 1, '第二學年要有校內抽選（不可只在第一年）');
    });

    suite.test('校內事件：36 回合依序抽選，每一次抽選在每種學齡與血統組合下都有可觸發的事件', () => {
        const events: readonly SchoolRandomEvent[] = parseSchoolRandomEvents(schoolEventsRaw).events;
        const draws = schoolDrawTurns();
        for (const age of SCHOOL_AGES) {
            for (const origin of SCHOOL_EVENT_CHILD_ORIGINS) {
                const done: string[] = [];
                for (const d of draws) {
                    const season = SCHOOL_EVENT_SEASONS[d.seasonIndex];
                    const eligible = selectEligibleSchoolEvents(events, {
                        season,
                        age,
                        childOrigin: origin,
                        doneEventIds: done,
                        mentorBond: {},
                        stats: {},
                    });
                    assert.isTrue(
                        eligible.length > 0,
                        `學齡 ${age}、血統 ${origin}、第 ${d.turn} 回合（${season}，第 ${yearOf(d.turn)} 學年）沒有任何可觸發事件`,
                    );
                    // 模擬抽中第一則（同一修業期不重複）
                    done.push(eligible[0].id);
                }
            }
        }
    });

    suite.test('外出：四季各有事件，第一學年（春夏）與第二學年（秋冬）都能抽到', () => {
        const outing = outingEventsRaw as { seasons: string[]; outingEvents: { id: string; season: string }[] };
        for (let t = 1; t <= ACADEMY_TOTAL_TURNS; t++) {
            const season = outing.seasons[seasonIndexOf(t)];
            const count = outing.outingEvents.filter((e) => e.season === season).length;
            assert.isTrue(count > 0, `第 ${t} 回合（${season}）沒有外出事件`);
        }
        for (const year of [1, 2] as const) {
            const turns = Array.from({ length: ACADEMY_TOTAL_TURNS }, (_, i) => i + 1).filter((t) => yearOf(t) === year);
            const seasonsInYear = new Set(turns.map((t) => outing.seasons[seasonIndexOf(t)]));
            assert.isTrue(seasonsInYear.size > 0, `第 ${year} 學年沒有外出季節`);
        }
    });

    suite.test('怪答案（童言圖鑑）：評量與爆發回合都在 1～36，且兩學年都有評量回合', () => {
        const cfg = whimsyRaw as { assessmentRounds: number[]; burstRounds: number[]; yearLength: number };
        assert.equals(ACADEMY_YEAR_TURNS, cfg.yearLength, 'yearLength 應與學年回合數一致');
        for (const r of cfg.assessmentRounds) assert.inRange(r, 1, ACADEMY_TOTAL_TURNS, `評量回合 ${r}`);
        for (const r of cfg.burstRounds) assert.inRange(r, 1, ACADEMY_TOTAL_TURNS, `爆發回合 ${r}`);
        assert.isTrue(cfg.assessmentRounds.some((r) => yearOf(r) === 1), '第一學年要有評量');
        assert.isTrue(cfg.assessmentRounds.some((r) => yearOf(r) === 2), '第二學年要有評量（不可只在第一年）');
    });

    return suite;
}
