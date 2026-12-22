/**
 * AcademyEventWire.test.ts — 學府事件接線（12/22 收尾）：走正式引擎流程 resolveAcademyAction，不直接呼叫事件模組。
 *
 * 1. 外出心情事件：旗標（ACADEMY_MOOD_STAGES.enabled）關閉時無任何事件紀事；開啟後每次外出恰一筆、
 *    同種子整局重跑結果一致、非外出回合不出現、每回合只結算一次。
 * 2. 結業考場趣聞：academy-exam-anecdotes.json 的 enabled 預設 false；開啟後結業時紀事恰一筆、同種子可重現、
 *    文字來自 ACADEXAM.zh-TW。
 * 3. 預設關閉時整局引擎結果與舊版一致（不多任何紀事）。
 * 宴會 300 金為暫定佔位，學府快照沒有金幣欄位，本接線沒有扣款路徑（沒有金額被扣兩次的可能）；宴會入口待流程層接。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_MOOD_STAGES, ACADEMY_MOOD_STAGE_RULES, moodStageOf } from '../assets/scripts/core/systems/nurture/AcademyMood';
import { moodEventsFor } from '../assets/scripts/core/systems/nurture/AcademyMoodEvents';
import { ACADEMY_EXAM_ANECDOTE_DATA } from '../assets/scripts/core/systems/nurture/AcademyExamAnecdote';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { chronicleDetailText } from '../assets/scripts/ui/core/AcademyChronicleText';
import examZhTw from '../assets/resources/i18n/parts/ACADEXAM.zh-TW.json';

const MOOD_TAG = 'ui.academy.chronicle.tag.outing';
const EXAM_TAG = 'ui.academy.chronicle.tag.exam';
const OUTING_TURNS = new Set([3, 8, 13, 20, 26]);
const PLACES = ['market', 'teahouse', 'hill', 'garden'];

function enroll(seed: string): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 40, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
}

function tagged(s: AcademyStateSnapshot, tag: string): AcademyStateSnapshot['chronicles'] {
    return s.chronicles.filter((c) => c.descArgs !== undefined && c.descArgs[0] === tag);
}

interface RunResult { final: AcademyStateSnapshot; outingTurns: number[]; perOutingNewTags: number[] }

/** 整局：中斷點取第一個候選，精力不足休息，指定回合外出，其餘練智；回報每次外出新增的外出見聞筆數 */
function runFull(seed: string): RunResult {
    let s = enroll(seed);
    const outingTurns: number[] = [];
    const perOutingNewTags: number[] = [];
    let outingIdx = 0;
    const tried = new Set<number>();
    for (let step = 0; !s.graduated; step++) {
        assert.isTrue(step < 500, `超過步數上限（停在第 ${s.currentTurn} 回合）`);
        if (s.pendingInterrupt) {
            s = resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: s.interruptOptions[0] }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (OUTING_TURNS.has(s.currentTurn) && !tried.has(s.currentTurn)) {
            tried.add(s.currentTurn);
            const before = tagged(s, MOOD_TAG).length;
            const turn = s.currentTurn;
            try {
                s = resolveAcademyAction(s, { actionType: 'OUTING', selectedOptionId: PLACES[outingIdx++ % PLACES.length] }, YINGCHUAN_GIMMICK);
            } catch { /* 該季已用完 */ continue; }
            outingTurns.push(turn);
            perOutingNewTags.push(tagged(s, MOOD_TAG).length - before);
            continue;
        }
        if (s.energy < 45) {
            s = resolveAcademyAction(s, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
            continue;
        }
        s = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
    }
    return { final: s, outingTurns, perOutingNewTags };
}

function withFlags(mood: boolean, exam: boolean, body: () => void): void {
    const prevMood = ACADEMY_MOOD_STAGES.enabled;
    const data = ACADEMY_EXAM_ANECDOTE_DATA as unknown as { enabled?: boolean };
    const prevExam = data.enabled;
    ACADEMY_MOOD_STAGES.enabled = mood;
    data.enabled = exam;
    try { body(); } finally { ACADEMY_MOOD_STAGES.enabled = prevMood; data.enabled = prevExam; }
}

export function createAcademyEventWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyEventWire (學府事件接線)');

    suite.test('旗標預設都開啟（總PM 12/22 裁定）', () => {
        assert.isTrue(ACADEMY_MOOD_STAGES.enabled, '心情旗標預設開');
        assert.isTrue((ACADEMY_EXAM_ANECDOTE_DATA as unknown as { enabled?: boolean }).enabled === true, '趣聞旗標預設開');
    });

    suite.test('預設關閉：整局沒有任何外出見聞或考場趣聞紀事', () => {
        withFlags(false, false, () => {
            const r = runFull('wire-off');
            assert.isTrue(r.outingTurns.length > 0, '整局應至少外出一次');
            assert.equals(0, tagged(r.final, MOOD_TAG).length, '無外出見聞');
            assert.equals(0, tagged(r.final, EXAM_TAG).length, '無考場趣聞');
        });
    });

    suite.test('外出心情事件：開啟後每次外出恰新增一筆，整局筆數＝外出次數，每筆文字取自事件池', () => {
        withFlags(true, false, () => {
            const r = runFull('wire-mood');
            assert.isTrue(r.outingTurns.length >= 2, `外出次數 ${r.outingTurns.length}`);
            for (const n of r.perOutingNewTags) assert.equals(1, n, '每次外出恰一筆（不重複跳）');
            const entries = tagged(r.final, MOOD_TAG);
            assert.equals(r.outingTurns.length, entries.length, '整局筆數＝外出次數');
            const turns = entries.map((c) => c.turn);
            assert.equals(turns.length, new Set(turns).size, '同一回合不會有兩筆');
            const pool = [...moodEventsFor('OUTING'), ...moodEventsFor('LISTEN_OPERA')].map((e) => e.lineKey);
            for (const c of entries) assert.isTrue(pool.indexOf(String(c.descArgs![1])) >= 0, `文字來自外出／聽戲事件池：${String(c.descArgs![1])}`);
            assert.equals(0, tagged(r.final, EXAM_TAG).length, '趣聞旗標關著不出現');
        });
    });

    suite.test('茶館走聽戲池、其餘去處走外出池（暫定對應）；宴會池不會被外出抽到', () => {
        withFlags(true, false, () => {
            const opera = moodEventsFor('LISTEN_OPERA').map((e) => e.lineKey);
            const outing = moodEventsFor('OUTING').map((e) => e.lineKey);
            const seen = new Set<string>();
            for (let i = 0; i < 24; i++) {
                for (const place of PLACES) {
                    const s = resolveAcademyAction({ ...enroll('wire-place-' + i), currentTurn: 3, energy: 40 }, { actionType: 'OUTING', selectedOptionId: place }, YINGCHUAN_GIMMICK);
                    const entries = tagged(s, MOOD_TAG);
                    assert.equals(1, entries.length, place + ' 恰一筆');
                    const text = String(entries[0].descArgs![1]);
                    seen.add(text);
                    const pool = place === 'teahouse' ? opera : outing;
                    assert.isTrue(pool.indexOf(text) >= 0, place + ' 事件應屬對應池：' + text);
                }
            }
            for (const text of [...opera, ...outing]) assert.isTrue(seen.has(text), '24 個種子內應抽到：' + text);
        });
    });

    suite.test('外出心情事件：同種子整局重跑結果完全一致（可重現）', () => {
        withFlags(true, false, () => {
            const a = runFull('wire-repeat');
            const b = runFull('wire-repeat');
            assert.equals(JSON.stringify(a.final), JSON.stringify(b.final), '快照一致');
        });
    });

    suite.test('外出心情事件：只有外出回合會結算，訓練與休息不新增', () => {
        withFlags(true, false, () => {
            let s = enroll('wire-nonouting');
            const before = tagged(s, MOOD_TAG).length;
            s = resolveAcademyAction(s, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
            assert.equals(before, tagged(s, MOOD_TAG).length, '休息不新增');
            s = { ...s, energy: 80 };
            s = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
            assert.equals(before, tagged(s, MOOD_TAG).length, '訓練不新增');
        });
    });

    suite.test('結業考場趣聞：開啟後紀事恰一筆，文字取自 ACADEXAM.zh-TW，同種子可重現', () => {
        withFlags(false, true, () => {
            const a = runFull('wire-exam');
            const entries = tagged(a.final, EXAM_TAG);
            assert.equals(1, entries.length, '結業趣聞恰一筆');
            const table = examZhTw as unknown as Record<string, string>;
            const text = String(entries[0].descArgs![1]);
            assert.isTrue(Object.prototype.hasOwnProperty.call(table, text), `紀事存的是語系鍵：${text}`);
            assert.equals(0, tagged(a.final, MOOD_TAG).length, '心情旗標關著不出現外出見聞');
            const b = runFull('wire-exam');
            assert.equals(JSON.stringify(a.final), JSON.stringify(b.final), '同種子一致');
        });
    });

    suite.test('紀事存鍵：顯示端換語系，缺譯退回繁中，換語言後文字跟著換', () => {
        withFlags(true, true, () => {
            const r = runFull('wire-lang');
            const mood = tagged(r.final, MOOD_TAG)[0];
            const exam = tagged(r.final, EXAM_TAG)[0];
            const zhMood = chronicleDetailText(mood);
            assert.isTrue(/[\u4e00-\u9fff]/.test(zhMood) && zhMood.indexOf('ui.academy') < 0, '缺譯退回繁中：' + zhMood);
            const en = (key: string): string => (key === mood.description ? '{0}: {1}' : key === String(mood.descArgs![1]) ? 'EN mood line' : key === 'ui.academy.chronicle.tag.outing' ? 'Outing note' : key);
            assert.equals('Outing note: EN mood line', chronicleDetailText(mood, en), '換語言後走語系表');
            const zhExam = chronicleDetailText(exam);
            assert.isTrue(zhExam.indexOf('exam.anecdote') < 0 && zhExam.indexOf('考場趣聞') >= 0, '趣聞退回繁中：' + zhExam);
        });
    });

    suite.test('兩個旗標同開：兩種紀事各自獨立、互不影響筆數', () => {
        withFlags(true, true, () => {
            const r = runFull('wire-both');
            assert.equals(1, tagged(r.final, EXAM_TAG).length, '趣聞一筆');
            assert.equals(r.outingTurns.length, tagged(r.final, MOOD_TAG).length, '外出見聞筆數＝外出次數');
        });
    });

    suite.test('外出心情固定 +1 段（總PM 12/22：事件不再改心情）；已在最高段則不變，事件仍給故事', () => {
        withFlags(true, false, () => {
            for (let stage = 0; stage <= 4; stage++) {
                for (const place of PLACES) {
                    for (const seed of ['m1', 'm2', 'm3']) {
                        const prev = { ...enroll(seed), currentTurn: 3, energy: 60, mood: ACADEMY_MOOD_STAGE_RULES.stageAnchorMood[stage] };
                        const next = resolveAcademyAction(prev, { actionType: 'OUTING', selectedOptionId: place }, YINGCHUAN_GIMMICK);
                        assert.equals(Math.min(4, stage + 1), moodStageOf(next.mood), `第${stage}段 ${place} ${seed} 外出後心情段`);
                        assert.equals(1, tagged(next, MOOD_TAG).length, '事件故事仍有一筆紀事');
                    }
                }
            }
        });
    });

    return suite;
}
