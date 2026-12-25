/**
 * AcademySchoolEvent.test.ts — 學府校內隨機事件接線（PROG-2-11179）
 *
 * 1. 事件表解析無錯、屬性 key 已對應學府五維
 * 2. 抽選條件：季節、年齡、血統、已完成、前置事件、好感／屬性下限
 * 3. 抽選點：回合 7 掛上 SCHOOL_EVENT 打斷點；同一修業期每季至多一件、不重複
 * 4. 結算寫回：好感、屬性（映射後）、已完成清單、紀錄
 * 5. 與季事件互斥：同回合季事件優先，校內事件順延到下一個結算點
 * 6. 存檔往返保留欄位；舊存檔沒有 childAge 不抽
 * 7. 畫面：A／B 借用季事件按鈕，文字取事件表 zh-TW；四語系提示鍵齊全且不含禁用字
 */
import { assert, TestSuite } from './TestRunner';
import { SchoolEventContext, selectEligibleSchoolEvents, SCHOOL_EVENT_SEASONS } from '../assets/scripts/core/systems/nurture/AcademySchoolEventEngine';
import {
    ACADEMY_SCHOOL_EVENT_ERRORS,
    ACADEMY_SCHOOL_EVENTS,
    AcademyAdmission,
    createAcademySnapshot,
    resolveAcademyAction,
    schoolEventDrawTurn,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { seasonIndexOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    ACADEMY_STAT_KEYS,
    AcademyControlMode,
    AcademyId,
    AcademyStateSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { sessionView } from '../assets/scripts/ui/core/AcademyFlowView';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

const STATS = { str: 30, lea: 40, int: 50, pol: 45, cha: 35 };

const ADMISSION: AcademyAdmission = {
    worldSeed: 'world-school-event',
    clanUuid: 'clan-school',
    childId: 'child-school',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { ...STATS },
    controlMode: AcademyControlMode.MANUAL,
    childAge: 16,
};

function ctxOf(over: Partial<SchoolEventContext> = {}): SchoolEventContext {
    return { season: 'spring', age: 16, childOrigin: null, doneEventIds: [], mentorBond: {}, stats: { ...STATS }, ...over };
}

function eligibleIds(over: Partial<SchoolEventContext>): string[] {
    return selectEligibleSchoolEvents(ACADEMY_SCHOOL_EVENTS, ctxOf(over)).map((e) => e.id);
}

/** 打斷點一律取第一個候選（與 AUTO 代選一致） */
function resolveFirst(s: AcademyStateSnapshot): AcademyStateSnapshot {
    return resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: s.interruptOptions[0] });
}

/** 有打斷點先代選，否則休息推進一回合 */
function stepOnce(s: AcademyStateSnapshot): AcademyStateSnapshot {
    return s.pendingInterrupt ? resolveFirst(s) : resolveAcademyAction(s, { actionType: 'REST' });
}

function advanceTo(s: AcademyStateSnapshot, turn: number): AcademyStateSnapshot {
    let cur = s;
    for (let guard = 0; cur.currentTurn < turn && guard < 200; guard++) cur = stepOnce(cur);
    return cur;
}

/** 跑完整個修業期；onPending 在每個待處理打斷點出現時呼叫 */
function runYear(s: AcademyStateSnapshot, onPending?: (cur: AcademyStateSnapshot) => void): AcademyStateSnapshot {
    let cur = s;
    for (let guard = 0; !cur.graduated && guard < 300; guard++) {
        if (cur.pendingInterrupt && onPending) onPending(cur);
        cur = stepOnce(cur);
    }
    return cur;
}

function zhTwOf(map: Readonly<Record<string, string>>): string {
    return map['zh-TW'];
}

export function createAcademySchoolEventSuite(): TestSuite {
    const suite = new TestSuite('AcademySchoolEvent (學府校內隨機事件接線 PROG-2-11179)');

    suite.test('事件表 62 件（原 32＋校園 30）、解析無錯，屬性 key 已對應學府五維', () => {
        assert.equals(0, ACADEMY_SCHOOL_EVENT_ERRORS.length, ACADEMY_SCHOOL_EVENT_ERRORS.join('；'));
        assert.equals(62, ACADEMY_SCHOOL_EVENTS.length);
        for (const e of ACADEMY_SCHOOL_EVENTS) {
            for (const o of e.options) {
                for (const k of Object.keys(o.statDelta)) {
                    assert.isTrue(ACADEMY_STAT_KEYS.indexOf(k as typeof ACADEMY_STAT_KEYS[number]) >= 0, `${e.id} 屬性 ${k} 不在學府五維`);
                }
            }
        }
    });

    suite.test('抽選：季節不符不抽（春季事件在冬季不出現，冬季事件會出現）', () => {
        const winter = eligibleIds({ season: 'winter' });
        assert.isTrue(winter.indexOf('school_rnd_04') >= 0, '冬季事件 school_rnd_04 應可抽');
        assert.isTrue(winter.indexOf('school_rnd_01') < 0, '春季事件 school_rnd_01 不應在冬季抽到');
    });

    suite.test('抽選：已完成的事件不再抽，前置事件未完成不抽、完成後才可抽', () => {
        assert.isTrue(eligibleIds({ season: 'summer', doneEventIds: [] }).indexOf('school_rnd_10') < 0, '前置 school_rnd_01 未完成，school_rnd_10 不應抽');
        assert.isTrue(eligibleIds({ season: 'summer', doneEventIds: ['school_rnd_01'] }).indexOf('school_rnd_10') >= 0, '前置完成後 school_rnd_10 可抽');
        assert.isTrue(eligibleIds({ season: 'spring', doneEventIds: ['school_rnd_01'] }).indexOf('school_rnd_01') < 0, '已完成的 school_rnd_01 不再抽');
    });

    suite.test('抽選：年齡 15～18 的界線（16 歲不抽 15 歲以下限定；14 歲一件都不抽）', () => {
        assert.isTrue(eligibleIds({ season: 'spring', age: 15 }).indexOf('school_rnd_06') < 0, '16 歲起的事件 15 歲不抽');
        assert.isTrue(eligibleIds({ season: 'spring', age: 16 }).indexOf('school_rnd_06') >= 0, '16 歲可抽 school_rnd_06');
        assert.isTrue(eligibleIds({ season: 'autumn', age: 16 }).indexOf('school_rnd_11') < 0, '17 歲起的事件 16 歲不抽');
        assert.isTrue(eligibleIds({ season: 'autumn', age: 17 }).indexOf('school_rnd_11') >= 0, '17 歲可抽 school_rnd_11');
        for (const season of SCHOOL_EVENT_SEASONS) {
            assert.equals(0, eligibleIds({ season, age: 14 }).length, `14 歲在 ${season} 不應有任何校內事件`);
        }
    });

    suite.test('抽選：血統 orphan 只給孤兒；null 或 biological 都不匹配', () => {
        assert.isTrue(eligibleIds({ season: 'spring', childOrigin: 'orphan' }).indexOf('school_rnd_05') >= 0, '孤兒應可抽 school_rnd_05');
        assert.isTrue(eligibleIds({ season: 'spring', childOrigin: 'biological' }).indexOf('school_rnd_05') < 0, '親生不應抽到孤兒事件');
        assert.isTrue(eligibleIds({ season: 'spring', childOrigin: null }).indexOf('school_rnd_05') < 0, '血統未知不應抽到孤兒事件');
    });

    suite.test('抽選點：回合 7 掛上 SCHOOL_EVENT，候選只來自春季且符合年齡，槽位記為已抽', () => {
        const s = advanceTo(createAcademySnapshot(ADMISSION), 7);
        assert.equals(7, s.currentTurn);
        assert.equals('SCHOOL_EVENT', s.pendingInterrupt ?? '');
        assert.isTrue(eligibleIds({ season: 'spring' }).indexOf(s.schoolEventPending ?? '') >= 0, `應從春季 16 歲候選抽出，實得 ${s.schoolEventPending}`);
        const event = ACADEMY_SCHOOL_EVENTS.find((e) => e.id === s.schoolEventPending);
        assert.equals(event?.options.map((o) => o.id).join(','), s.interruptOptions.join(','));
        assert.equals('0', (s.schoolEventsDrawn ?? []).join(','));
        assert.equals(7, schoolEventDrawTurn(0));
    });

    suite.test('同一修業期：整年推進每季各抽一件校內事件，id 不重複，抽到的事件符合該季', () => {
        const drawn: Array<{ turn: number; id: string }> = [];
        const end = runYear(createAcademySnapshot(ADMISSION), (cur) => {
            if (cur.pendingInterrupt === 'SCHOOL_EVENT') drawn.push({ turn: cur.currentTurn, id: cur.schoolEventPending ?? '' });
        });
        assert.isTrue(end.graduated);
        assert.equals(4, drawn.length, `應抽 4 件（每季一件），實得 ${drawn.length}`);
        assert.equals(4, new Set(drawn.map((d) => d.id)).size, '同一修業期不可重複');
        assert.equals('0,1,2,3', (end.schoolEventsDrawn ?? []).join(','));
        assert.equals(drawn.map((d) => d.id).join(','), (end.schoolEventDoneIds ?? []).join(','));
        for (const d of drawn) {
            const ev = ACADEMY_SCHOOL_EVENTS.find((e) => e.id === d.id);
            assert.isTrue(!!ev, `找不到事件 ${d.id}`);
            const season = SCHOOL_EVENT_SEASONS[seasonIndexOf(d.turn)];
            assert.isTrue(ev!.trigger.season === season || ev!.trigger.season === 'any', `${d.id} 不屬於 ${season}`);
        }
    });

    suite.test('結算寫回：好感與屬性（martial→str）寫入學府狀態，已完成清單與紀錄更新，輸入快照不變', () => {
        const base = advanceTo(createAcademySnapshot(ADMISSION), 7);
        const pending: AcademyStateSnapshot = JSON.parse(JSON.stringify(base));
        pending.pendingInterrupt = 'SCHOOL_EVENT';
        pending.schoolEventPending = 'school_rnd_01';
        pending.interruptOptions = ['try_lift', 'ask_form'];
        const before = JSON.stringify(pending);
        const next = resolveAcademyAction(pending, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'try_lift' });
        assert.equals(before, JSON.stringify(pending), '輸入快照不應被改動');
        // try_lift：zhao_yun 好感 +6，martial +3 → str +3；其餘屬性不變
        assert.equals(6, next.schoolMentorBond?.zhao_yun ?? 0);
        assert.equals(base.stats.str + 3, next.stats.str);
        assert.equals(base.stats.lea, next.stats.lea);
        assert.equals(base.stats.int, next.stats.int);
        assert.equals('school_rnd_01', (next.schoolEventDoneIds ?? []).join(','));
        assert.equals(null, next.schoolEventPending ?? null);
        assert.equals('SCHOOL_EVENT', pending.pendingInterrupt ?? '', '輸入快照的打斷點應保持');
        assert.equals(null, next.pendingInterrupt);
        const last = next.chronicles[next.chronicles.length - 1];
        assert.equals('SCHOOL_EVENT', last.kind, '類別為校內事件');
        assert.equals('ui.academy.chronicle.desc.event_pair', last.description, '內文為 i18n 鍵');
        assert.contains((last.descArgs ?? []).join('|'), zhTwOf(ACADEMY_SCHOOL_EVENTS[0].title));
        assert.contains((last.descArgs ?? []).join('|'), '雙手穩穩接住');
    });

    suite.test('結算：選項不存在時拋錯，不寫入狀態', () => {
        const base = advanceTo(createAcademySnapshot(ADMISSION), 7);
        const pending: AcademyStateSnapshot = JSON.parse(JSON.stringify(base));
        pending.pendingInterrupt = 'SCHOOL_EVENT';
        pending.schoolEventPending = 'school_rnd_01';
        pending.interruptOptions = ['try_lift', 'ask_form'];
        assert.throws(() => resolveAcademyAction(pending, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: 'no_such_option' }));
    });

    suite.test('互斥順延：同一回合季事件優先，校內事件順延到下一個結算點（不同時掛兩個打斷點）', () => {
        // 季序 0 的校內槽位（第 7 回合）未抽；第 14 回合季序 1 的季事件到期
        const start: AcademyStateSnapshot = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION)));
        start.currentTurn = 13;
        start.seasonEventsDrawn = [0];
        start.schoolEventsDrawn = [];
        const atSeason = resolveAcademyAction(start, { actionType: 'REST' });
        assert.equals(14, atSeason.currentTurn);
        assert.equals('SEASON_EVENT', atSeason.pendingInterrupt ?? '');
        assert.equals(null, atSeason.schoolEventPending ?? null, '同回合不可同時掛校內事件');
        assert.equals('', (atSeason.schoolEventsDrawn ?? []).join(','), '順延的校內槽位不應記為已抽');

        const afterSeason = resolveFirst(atSeason);
        assert.equals(null, afterSeason.pendingInterrupt);
        const atSchool = resolveAcademyAction(afterSeason, { actionType: 'REST' });
        assert.equals(15, atSchool.currentTurn);
        assert.equals('SCHOOL_EVENT', atSchool.pendingInterrupt ?? '', '順延的校內事件應在下一個結算點掛上');
        assert.equals('0', (atSchool.schoolEventsDrawn ?? []).join(','));
    });

    suite.test('存檔往返：JSON 往返後保留校內事件欄位，續行可結算且同一季不重抽', () => {
        const pending = advanceTo(createAcademySnapshot(ADMISSION), 7);
        const restored: AcademyStateSnapshot = JSON.parse(JSON.stringify(pending));
        assert.equals(16, restored.childAge ?? 0);
        assert.equals(pending.schoolEventPending ?? '', restored.schoolEventPending ?? '');
        assert.equals('0', (restored.schoolEventsDrawn ?? []).join(','));

        const settled = resolveFirst(restored);
        const reloaded: AcademyStateSnapshot = JSON.parse(JSON.stringify(settled));
        assert.equals(settled.schoolEventDoneIds?.join(',') ?? '', reloaded.schoolEventDoneIds?.join(',') ?? '');
        assert.equals(JSON.stringify(settled.schoolMentorBond ?? {}), JSON.stringify(reloaded.schoolMentorBond ?? {}));
        assert.equals(16, reloaded.childAge ?? 0);

        const advanced = advanceTo(reloaded, 16);
        assert.equals('0,1', (advanced.schoolEventsDrawn ?? []).join(','), '第二季槽位應被抽，且第一季不重抽');
        assert.isTrue((advanced.schoolEventDoneIds ?? []).length >= 1);
    });

    suite.test('舊存檔沒有 childAge：不抽校內事件（年齡視為 0）', () => {
        const noAge: AcademyAdmission = { ...ADMISSION };
        delete noAge.childAge;
        let sawSchool = false;
        const end = runYear(createAcademySnapshot(noAge), (cur) => {
            if (cur.pendingInterrupt === 'SCHOOL_EVENT') sawSchool = true;
        });
        assert.isTrue(end.graduated);
        assert.isFalse(sawSchool, '沒有年齡資料時不應抽到校內事件');
        assert.equals(0, (end.schoolEventDoneIds ?? []).length);
    });

    suite.test('畫面：校內事件借用 A／B 按鈕，標題與選項取事件表 zh-TW，說明放在修業紀錄區', () => {
        // 潁川學府要帶專屬機制狀態（sessionView 讀取教官清單），故用 YINGCHUAN_GIMMICK 建快照
        const pending: AcademyStateSnapshot = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION, YINGCHUAN_GIMMICK)));
        pending.currentTurn = 7;
        pending.pendingInterrupt = 'SCHOOL_EVENT';
        pending.schoolEventPending = 'school_rnd_01';
        pending.interruptOptions = ['try_lift', 'ask_form'];
        const view = sessionView({ snapshot: pending, childName: '少主', mode: 'interrupt', settle: null, notice: '', pickedCards: [] });
        assert.equals('演武場借槍', view.texts.acGimmickTitle);
        assert.equals('雙手穩穩接住', view.texts.acEventALabel);
        assert.equals('先請教發力架式', view.texts.acEventBLabel);
        assert.contains(view.texts.acSessLog, '趙雲教官把長槍立在架上');
        assert.contains(view.texts.acSessLog, 'ui.academy.school_event.hint');
        assert.isTrue(view.actives.btnAcEventA && view.actives.btnAcEventB && view.enabled.btnAcEventA && view.enabled.btnAcEventB);
        assert.isFalse(view.actives.acInterruptBox);
        assert.isFalse(view.enabled.btnAcTrain_str);
    });

    suite.test('文字：提示鍵四語系齊全，校內事件 zh-TW 文字不含「AI」「系統」', () => {
        const dicts = [zhTW, zhCN, en, ja] as unknown as Array<Record<string, string>>;
        for (const dict of dicts) {
            const v = dict['ui.academy.school_event.hint'];
            assert.isTrue(typeof v === 'string' && v.length > 0, '缺少 ui.academy.school_event.hint');
            assert.notContains(v, 'AI');
            assert.notContains(v, '系統');
        }
        for (const e of ACADEMY_SCHOOL_EVENTS) {
            const texts = [zhTwOf(e.title), zhTwOf(e.description), ...e.options.map((o) => zhTwOf(o.label))];
            for (const t of texts) {
                assert.notContains(t, 'AI');
                assert.notContains(t, '系統');
            }
        }
    });

    return suite;
}
