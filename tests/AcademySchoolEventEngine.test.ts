/**
 * AcademySchoolEventEngine — 學府隨機事件選取與結算（PROG-2-10535）
 *
 * Unity 對照：EditMode Test 直接驅動純 C# 事件導演，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import { AcademyRng } from '../assets/scripts/core/systems/nurture/AcademyDeterministicRng';
import {
    AcademySchoolEventError,
    SchoolEventContext,
    SchoolRandomEvent,
    normalizeSchoolEventChildOrigin,
    parseSchoolRandomEvents,
    pickSchoolRandomEvent,
    selectEligibleSchoolEvents,
    settleSchoolEvent,
} from '../assets/scripts/core/systems/nurture/AcademySchoolEventEngine';
import schoolEventsJson from '../assets/resources/data/life-school-random-events.json';

const SEED = 'ab'.repeat(32);

function baseCtx(overrides: Partial<SchoolEventContext> = {}): SchoolEventContext {
    return {
        season: 'spring',
        age: 15,
        childOrigin: 'biological',
        doneEventIds: [],
        mentorBond: {},
        stats: {},
        ...overrides,
    };
}

function makeEvent(id: string, extra: Partial<SchoolRandomEvent> = {}): SchoolRandomEvent {
    return {
        id,
        trigger: { season: 'any', minAge: 15, maxAge: 18, childOrigin: 'any' },
        title: { 'zh-TW': id },
        description: { 'zh-TW': id },
        options: [
            { id: 'a', label: { 'zh-TW': 'A' }, mentorBondDelta: { zhao_yun: 2 }, statDelta: { martial: 1 } },
            { id: 'b', label: { 'zh-TW': 'B' }, mentorBondDelta: {}, statDelta: { charm: 2 } },
        ],
        ...extra,
    };
}

export function createAcademySchoolEventEngineSuite(): TestSuite {
    const suite = new TestSuite('AcademySchoolEventEngine (學府隨機事件 PROG-2-10535)');

    suite.test('資料：life-school-random-events.json 12 則全部通過解析且無錯誤', () => {
        const parsed = parseSchoolRandomEvents(schoolEventsJson);
        assert.equals(0, parsed.errors.length, parsed.errors.join('; '));
        assert.equals(12, parsed.events.length);
        const ids = parsed.events.map((e) => e.id);
        assert.equals(12, new Set(ids).size);
    });

    suite.test('篩選：季節與年齡區間決定可觸發事件（春季 15 歲僅含 01 不含夏季事件）', () => {
        const { events } = parseSchoolRandomEvents(schoolEventsJson);
        const ids = selectEligibleSchoolEvents(events, baseCtx()).map((e) => e.id);
        assert.isTrue(ids.indexOf('school_rnd_01') >= 0, '01 應可觸發');
        assert.isTrue(ids.indexOf('school_rnd_02') < 0, '夏季事件不應在春季觸發');
        assert.isTrue(ids.indexOf('school_rnd_06') < 0, '16 歲起的事件 15 歲不應觸發');
        assert.isTrue(ids.indexOf('school_rnd_11') < 0, '17 歲起的事件不應觸發');
    });

    suite.test('血統：孤兒專屬事件只對 orphan 觸發；未知血統值只能匹配 any 事件', () => {
        const { events } = parseSchoolRandomEvents(schoolEventsJson);
        const orphanIds = selectEligibleSchoolEvents(events, baseCtx({ childOrigin: 'orphan' })).map((e) => e.id);
        assert.isTrue(orphanIds.indexOf('school_rnd_05') >= 0);
        const bioIds = selectEligibleSchoolEvents(events, baseCtx({ childOrigin: 'biological' })).map((e) => e.id);
        assert.isTrue(bioIds.indexOf('school_rnd_05') < 0);
        const unknownIds = selectEligibleSchoolEvents(events, baseCtx({ childOrigin: 'alien' })).map((e) => e.id);
        assert.isTrue(unknownIds.indexOf('school_rnd_05') < 0, '未知血統不應匹配孤兒事件');
        assert.isTrue(unknownIds.indexOf('school_rnd_01') >= 0, '未知血統仍可匹配 any 事件');
        const nullIds = selectEligibleSchoolEvents(events, baseCtx({ childOrigin: null })).map((e) => e.id);
        assert.isTrue(nullIds.indexOf('school_rnd_05') < 0);
        assert.equals('reborn', normalizeSchoolEventChildOrigin('reborn'));
        assert.equals(null, normalizeSchoolEventChildOrigin('unknown'));
        assert.equals(null, normalizeSchoolEventChildOrigin(42));
    });

    suite.test('前置事件：requiresEventDone 未完成時 10 不觸發，完成 01 後才觸發', () => {
        const { events } = parseSchoolRandomEvents(schoolEventsJson);
        const ctxBefore = baseCtx({ age: 16 });
        assert.isTrue(selectEligibleSchoolEvents(events, ctxBefore).map((e) => e.id).indexOf('school_rnd_10') < 0);
        const ctxAfter = baseCtx({ age: 16, doneEventIds: ['school_rnd_01'] });
        assert.isTrue(selectEligibleSchoolEvents(events, ctxAfter).map((e) => e.id).indexOf('school_rnd_10') >= 0);
    });

    suite.test('一次性：已完成的事件不會再被列入候選', () => {
        const events = [makeEvent('e1'), makeEvent('e2')];
        const ids = selectEligibleSchoolEvents(events, baseCtx({ doneEventIds: ['e1'] })).map((e) => e.id);
        assert.equals('e2', ids.join(','));
    });

    suite.test('好感與屬性下限：未達門檻不觸發，達標才觸發', () => {
        const gated = makeEvent('gated', {
            trigger: { season: 'any', minAge: 15, maxAge: 18, childOrigin: 'any', minMentorBond: { zhao_yun: 10 }, minStats: { martial: 5 } },
        });
        const low = baseCtx({ mentorBond: { zhao_yun: 9 }, stats: { martial: 5 } });
        assert.equals(0, selectEligibleSchoolEvents([gated], low).length, '好感不足');
        const weakStat = baseCtx({ mentorBond: { zhao_yun: 10 }, stats: { martial: 4 } });
        assert.equals(0, selectEligibleSchoolEvents([gated], weakStat).length, '屬性不足');
        const ok = baseCtx({ mentorBond: { zhao_yun: 10 }, stats: { martial: 5 } });
        assert.equals(1, selectEligibleSchoolEvents([gated], ok).length);
    });

    suite.test('抽選：同種子同結果；沒有可觸發事件回傳 null', () => {
        const { events } = parseSchoolRandomEvents(schoolEventsJson);
        const ctx = baseCtx({ age: 16 });
        const first = pickSchoolRandomEvent(events, ctx, new AcademyRng(SEED), 'pick');
        const second = pickSchoolRandomEvent(events, ctx, new AcademyRng(SEED), 'pick');
        assert.isTrue(first !== null);
        assert.equals(first!.id, second!.id);
        assert.equals(null, pickSchoolRandomEvent([], ctx, new AcademyRng(SEED)));
        const winterOnly = makeEvent('winter-only', {
            trigger: { season: 'winter', minAge: 15, maxAge: 18, childOrigin: 'any' },
        });
        assert.equals(null, pickSchoolRandomEvent([winterOnly], baseCtx({ season: 'spring' }), new AcademyRng(SEED)));
    });

    suite.test('加權：權重 3 的事件被抽中的次數明顯多於權重 1（固定種子，可重播）', () => {
        const heavy = makeEvent('heavy', { weight: 3 });
        const light = makeEvent('light', { weight: 1 });
        const rng = new AcademyRng(SEED);
        let heavyHits = 0;
        const total = 400;
        for (let i = 0; i < total; i++) {
            const picked = pickSchoolRandomEvent([heavy, light], baseCtx(), rng, `w${i}`);
            if (picked && picked.id === 'heavy') heavyHits++;
        }
        // 期望約 300；寬鬆門檻避免對 PRNG 細節過度依賴
        assert.isTrue(heavyHits > 240 && heavyHits < 360, `heavy 命中 ${heavyHits}／${total}`);
    });

    suite.test('結算：好感與屬性依 delta 相加，已完成清單加入本事件，輸入狀態不被改動', () => {
        const event = makeEvent('settle-me');
        const ctx = baseCtx({ mentorBond: { zhao_yun: 5 }, stats: { martial: 2 }, doneEventIds: ['older'] });
        const result = settleSchoolEvent(event, 'a', ctx);
        assert.equals(7, result.mentorBond.zhao_yun);
        assert.equals(3, result.stats.martial);
        assert.equals('older,settle-me', result.doneEventIds.join(','));
        assert.equals(5, ctx.mentorBond.zhao_yun, '輸入好感不應被改動');
        assert.equals(2, ctx.stats.martial, '輸入屬性不應被改動');
        assert.equals('older', ctx.doneEventIds.join(','), '輸入清單不應被改動');
        const again = settleSchoolEvent(event, 'b', { ...ctx, doneEventIds: result.doneEventIds });
        assert.equals(1, again.doneEventIds.filter((id) => id === 'settle-me').length, '同事件不重複寫入');
        assert.equals(2, again.stats.charm);
    });

    suite.test('結算：未知選項丟出 AcademySchoolEventError', () => {
        let caught: unknown = null;
        try {
            settleSchoolEvent(makeEvent('e'), 'nope', baseCtx());
        } catch (err) {
            caught = err;
        }
        assert.isTrue(caught instanceof AcademySchoolEventError, '應為 AcademySchoolEventError');
    });

    suite.test('防呆：壞事件被略過並回報，其餘合格事件照常保留', () => {
        const raw = {
            events: [
                { id: 'good', trigger: { season: 'spring', minAge: 15, maxAge: 18, childOrigin: 'any' },
                  title: { 'zh-TW': 'ok' }, description: { 'zh-TW': 'ok' },
                  options: [{ id: 'o', label: { 'zh-TW': 'o' }, mentorBondDelta: {}, statDelta: {} }] },
                { id: 'bad-origin', trigger: { season: 'spring', minAge: 15, maxAge: 18, childOrigin: 'alien' },
                  title: { 'zh-TW': 'x' }, description: { 'zh-TW': 'x' },
                  options: [{ id: 'o', label: { 'zh-TW': 'o' }, mentorBondDelta: {}, statDelta: {} }] },
                { id: 'good', trigger: { season: 'any', minAge: 15, maxAge: 18, childOrigin: 'any' },
                  title: { 'zh-TW': 'dup' }, description: { 'zh-TW': 'dup' },
                  options: [{ id: 'o', label: { 'zh-TW': 'o' }, mentorBondDelta: {}, statDelta: {} }] },
                { id: 'bad-season', trigger: { season: 'monsoon', minAge: 15, maxAge: 18, childOrigin: 'any' },
                  title: { 'zh-TW': 'x' }, description: { 'zh-TW': 'x' },
                  options: [{ id: 'o', label: { 'zh-TW': 'o' }, mentorBondDelta: {}, statDelta: {} }] },
                { id: 'no-options', trigger: { season: 'any', minAge: 15, maxAge: 18, childOrigin: 'any' },
                  title: { 'zh-TW': 'x' }, description: { 'zh-TW': 'x' }, options: [] },
                { trigger: {} },
            ],
        };
        const parsed = parseSchoolRandomEvents(raw);
        assert.equals('good', parsed.events.map((e) => e.id).join(','));
        assert.equals(5, parsed.errors.length, parsed.errors.join('; '));
        assert.equals(0, parseSchoolRandomEvents(null).events.length);
        assert.equals(1, parseSchoolRandomEvents(null).errors.length);
    });

    return suite;
}
