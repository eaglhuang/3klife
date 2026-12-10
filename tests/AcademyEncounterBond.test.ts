/**
 * AcademyEncounterBond.test.ts — 學府相遇結果轉結緣候選與好感寫入指令的純函式：
 * 未相遇不產出、好感寫入逐筆、成婚門檻過濾、同對同季去重、排序穩定、可序列化、不改輸入。
 */
import { assert, TestSuite } from './TestRunner';
import {
    planAcademyEncounterBond,
    type AcademyEncounterBondRecord,
} from '../assets/scripts/core/systems/nurture/AcademyEncounterBond';
import type { AcademyOutingEncounterResult } from '../assets/scripts/core/systems/nurture/AcademyOutingEncounter';

const CONFIG = { bondAffinityToMarry: 70 };

function encountered(over: Partial<AcademyOutingEncounterResult> = {}): AcademyOutingEncounterResult {
    return {
        encountered: true,
        generalId: 'zhao-yun',
        titleKey: 'ui.academy.encounter.market.title',
        lineKey: 'ui.academy.encounter.market.line_01',
        favorDelta: 4,
        newFavor: 75,
        bondCandidate: true,
        chancePct: 40,
        ...over,
    };
}

function notEncountered(): AcademyOutingEncounterResult {
    return {
        encountered: false,
        generalId: null,
        titleKey: null,
        lineKey: null,
        favorDelta: 0,
        newFavor: 10,
        bondCandidate: false,
        chancePct: 40,
    };
}

function rec(over: Partial<AcademyEncounterBondRecord> = {}, result: Partial<AcademyOutingEncounterResult> = {}): AcademyEncounterBondRecord {
    return { pupilId: 'pupil-a', turn: 3, seasonIndex: 0, result: encountered(result), ...over };
}

export function createAcademyEncounterBondSuite(): TestSuite {
    const suite = new TestSuite('AcademyEncounterBond');

    suite.test('空輸入與全部未相遇時沒有任何輸出', () => {
        const empty = planAcademyEncounterBond([], CONFIG);
        assert.equals(0, empty.candidates.length, '空輸入無候選');
        assert.equals(0, empty.favorWrites.length, '空輸入無好感寫入');
        const none = planAcademyEncounterBond([{ pupilId: 'p', turn: 1, seasonIndex: 0, result: notEncountered() }], CONFIG);
        assert.equals(0, none.candidates.length, '未相遇無候選');
        assert.equals(0, none.favorWrites.length, '未相遇無好感寫入');
    });

    suite.test('相遇的每一筆都產生一條好感寫入，giftValue 為好感增量', () => {
        const plan = planAcademyEncounterBond(
            [rec({ turn: 1 }, { generalId: 'guan-yu', favorDelta: 3, newFavor: 20, bondCandidate: false }), rec({ turn: 2 }, { generalId: 'lu-bu', favorDelta: 5, newFavor: 30, bondCandidate: false })],
            CONFIG,
        );
        assert.equals(2, plan.favorWrites.length, '每筆相遇一條好感寫入');
        assert.equals(JSON.stringify([{ generalId: 'guan-yu', giftValue: 3 }, { generalId: 'lu-bu', giftValue: 5 }]), JSON.stringify(plan.favorWrites), '好感寫入依輸入順序、值為增量');
        assert.equals(0, plan.candidates.length, '好感未達成婚門檻不列候選');
    });

    suite.test('結緣候選旗標為真但增量後好感低於成婚門檻，不列候選（門檻以結緣系統為準）', () => {
        const plan = planAcademyEncounterBond([rec({}, { newFavor: 65, bondCandidate: true })], CONFIG);
        assert.equals(0, plan.candidates.length, '65 < 70 不列候選');
        assert.equals(1, plan.favorWrites.length, '仍寫入好感');
    });

    suite.test('旗標為假但好感已達門檻時不列候選（候選必須同時滿足旗標）', () => {
        const plan = planAcademyEncounterBond([rec({}, { newFavor: 80, bondCandidate: false })], CONFIG);
        assert.equals(0, plan.candidates.length, '旗標假不列候選');
    });

    suite.test('達門檻的相遇列為候選，欄位完整', () => {
        const plan = planAcademyEncounterBond([rec({ pupilId: 'pupil-z', turn: 9, seasonIndex: 2 }, { generalId: 'zhou-yu', newFavor: 88 })], CONFIG);
        assert.equals(1, plan.candidates.length, '一筆候選');
        const c = plan.candidates[0];
        assert.equals('academy-outing', c.source, '來源標記');
        assert.equals('pupil-z', c.pupilId, '學府武將');
        assert.equals('zhou-yu', c.generalId, '候選武將');
        assert.equals(2, c.seasonIndex, '季序');
        assert.equals(9, c.turn, '回合');
        assert.equals(88, c.favor, '增量後好感');
    });

    suite.test('同一對武將同一季多次相遇只列一次候選，保留第一筆', () => {
        const plan = planAcademyEncounterBond(
            [
                rec({ turn: 4 }, { newFavor: 72 }),
                rec({ turn: 5 }, { newFavor: 90 }),
                rec({ turn: 6 }, { newFavor: 95 }),
            ],
            CONFIG,
        );
        assert.equals(1, plan.candidates.length, '同對同季只一筆');
        assert.equals(4, plan.candidates[0].turn, '保留第一筆（回合 4）');
        assert.equals(72, plan.candidates[0].favor, '保留第一筆的好感');
        assert.equals(3, plan.favorWrites.length, '好感寫入仍逐筆計入');
    });

    suite.test('同一對武將跨季各列一次；同季不同學府武將也各列一次', () => {
        const plan = planAcademyEncounterBond(
            [
                rec({ pupilId: 'pupil-a', seasonIndex: 0, turn: 1 }),
                rec({ pupilId: 'pupil-a', seasonIndex: 1, turn: 5 }),
                rec({ pupilId: 'pupil-b', seasonIndex: 0, turn: 2 }),
                rec({ pupilId: 'pupil-a', seasonIndex: 0, turn: 3 }),
            ],
            CONFIG,
        );
        assert.equals(3, plan.candidates.length, '(a,季0)、(a,季1)、(b,季0) 各一筆');
    });

    suite.test('輸出與輸入順序無關，依季、學府武將、武將 id 排序', () => {
        const a = rec({ pupilId: 'pupil-b', seasonIndex: 1, turn: 2 }, { generalId: 'x-gen' });
        const b = rec({ pupilId: 'pupil-a', seasonIndex: 0, turn: 3 }, { generalId: 'y-gen' });
        const c = rec({ pupilId: 'pupil-a', seasonIndex: 0, turn: 1 }, { generalId: 'x-gen' });
        const forward = planAcademyEncounterBond([a, b, c], CONFIG);
        const backward = planAcademyEncounterBond([c, b, a], CONFIG);
        assert.equals(JSON.stringify(forward.candidates), JSON.stringify(backward.candidates), '候選順序與輸入無關');
        assert.equals('pupil-a|x-gen|0', `${forward.candidates[0].pupilId}|${forward.candidates[0].generalId}|${forward.candidates[0].seasonIndex}`, '第一筆為季 0、學府武將 a、武將 x');
    });

    suite.test('輸出可 JSON 序列化並還原為相同內容', () => {
        const plan = planAcademyEncounterBond(
            [rec({}, { newFavor: 80 }), rec({ turn: 8 }, { generalId: 'zhang-liao', favorDelta: 6, newFavor: 66, bondCandidate: true })],
            CONFIG,
        );
        const round = JSON.parse(JSON.stringify(plan)) as typeof plan;
        assert.equals(JSON.stringify(plan), JSON.stringify(round), '序列化往返一致');
    });

    suite.test('不修改傳入的紀錄', () => {
        const input = [rec({}, { newFavor: 85 }), rec({ turn: 7 }, { generalId: 'lu-meng', newFavor: 77 })];
        const snapshot = JSON.stringify(input);
        planAcademyEncounterBond(input, CONFIG);
        assert.equals(snapshot, JSON.stringify(input), '輸入未被改動');
    });

    suite.test('門檻隨設定變動：門檻降為 60 時 65 也成為候選', () => {
        const plan = planAcademyEncounterBond([rec({}, { newFavor: 65, bondCandidate: true })], { bondAffinityToMarry: 60 });
        assert.equals(1, plan.candidates.length, '門檻 60 時 65 列候選');
    });

    suite.test('好感寫入冪等：同一筆相遇（同對同季同回合）重複只寫一次，帶已套用鍵再呼叫不重寫', () => {
        const dup = [rec({ turn: 4 }, { generalId: 'zhou-yu', favorDelta: 4, newFavor: 40 }), rec({ turn: 4 }, { generalId: 'zhou-yu', favorDelta: 4, newFavor: 40 })];
        const first = planAcademyEncounterBond(dup, CONFIG);
        assert.equals(1, first.favorWrites.length, '同批重複只寫一次');
        assert.equals(1, first.writeKeys.length, '鍵與寫入一一對應');
        const again = planAcademyEncounterBond(dup, CONFIG, first.writeKeys);
        assert.equals(0, again.favorWrites.length, '已套用的鍵不再寫');
        const other = planAcademyEncounterBond([rec({ turn: 5 }, { generalId: 'zhou-yu', favorDelta: 4, newFavor: 44 })], CONFIG, first.writeKeys);
        assert.equals(1, other.favorWrites.length, '不同回合的相遇照常寫');
    });

    return suite;
}
