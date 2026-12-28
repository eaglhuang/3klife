/**
 * 學府先生離開告示 view-model 測試（AcademyReplacementNoticeModel）。
 * 涵蓋：轉蛋教官卡（容貌如昔、年歲不詳）、退役教官只顯示年紀（不標年事已高）、沒有人選的代課提示與按鈕、
 * 人選最多 3 張且順序與 Teacher 一致、告示開關與紅點、說明文字不解釋原因。
 * 純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import {
    createAcademyReplacementFlowState,
    triggerAcademyDeparture,
    applyAcademyReplacementChoice,
    type AcademyDepartureInput,
    type AcademyReplacementFlowState,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementFlow';
import {
    pickAcademyReplacementTeachers,
    REPLACEMENT_AGE_MARK_UNKNOWN,
    REPLACEMENT_CAPTION_MARK_STEADY,
    type ReplacementCandidateInput,
} from '../assets/scripts/core/systems/nurture/AcademyReplacementTeacher';
import {
    buildAcademyReplacementNoticeView,
    academyReplacementRedDot,
    applyNoticeButton,
    choiceOfNoticeButton,
    isAcademyReplacementNoticeOpen,
    ACADEMY_REPLACEMENT_NOTICE_FALLBACK_ZH_TW,
    NOTICE_AGE_UNKNOWN_KEY,
    NOTICE_CAPTION_STEADY_KEY,
    NOTICE_HINT_SUBSTITUTE_KEY,
    NOTICE_TITLE_KEY,
    type AcademyReplacementNoticeView,
    type NoticeButton,
} from '../assets/scripts/ui/core/AcademyReplacementNoticeModel';

function gacha(id: string): ReplacementCandidateInput {
    return { id, kind: 'gacha_card', isTeachingNow: false };
}

function retired(id: string, age: number): ReplacementCandidateInput {
    return { id, kind: 'retired_general', isTeachingNow: false, age, specialty: '文' };
}

function departure(candidates: ReplacementCandidateInput[], departedTeacherId = 'D-1'): AcademyDepartureInput {
    return { departedTeacherId, reason: 'OLD_AGE', hadSeat: true, candidates };
}

/** 觸發一次老死補位，回傳流程狀態 */
function stateWith(candidates: ReplacementCandidateInput[]): AcademyReplacementFlowState {
    return triggerAcademyDeparture(createAcademyReplacementFlowState(10), departure(candidates));
}

function viewOf(state: AcademyReplacementFlowState): AcademyReplacementNoticeView {
    const v = buildAcademyReplacementNoticeView(state, '張三');
    assert.isTrue(v !== null, '告示應顯示');
    return v!;
}

function buttonActions(buttons: readonly NoticeButton[]): string[] {
    return buttons.map(b => b.action);
}

function assertJson(expected: unknown, actual: unknown, msg?: string): void {
    assert.equals(JSON.stringify(expected), JSON.stringify(actual), msg);
}

export function createAcademyReplacementNoticeModelSuite(): TestSuite {
    const suite = new TestSuite('AcademyReplacementNoticeModel 學府先生離開告示 view-model');

    suite.test('轉蛋教官卡：小字為 steady_looks（容貌如昔），年齡欄為 unknown_age（年歲不詳）', () => {
        const v = viewOf(stateWith([gacha('G-1')]));
        assert.lengthEquals(1, v.cards);
        const card = v.cards[0];
        assert.equals('gacha_card', card.kind);
        assert.isTrue(card.caption !== null, '轉蛋卡應有小字');
        assert.equals(NOTICE_CAPTION_STEADY_KEY, card.caption!.key);
        assert.equals('容貌如昔', card.caption!.fallback);
        assert.equals(REPLACEMENT_CAPTION_MARK_STEADY, 'steady_looks');
        assert.equals('unknown', card.age.mark);
        assert.equals(NOTICE_AGE_UNKNOWN_KEY, card.age.text.key);
        assert.equals('年歲不詳', card.age.text.fallback);
        assert.equals(REPLACEMENT_AGE_MARK_UNKNOWN, 'unknown_age');
        assert.equals(null, card.specialty);
    });

    suite.test('退役教官不標年事已高：60 歲只顯示年紀，卡上與文字都不出現該標記', () => {
        const old = viewOf(stateWith([retired('R-OLD', 60)])).cards[0];
        assert.equals('retired_general', old.kind);
        assert.equals('years', old.age.mark);
        assert.equals(60, (old.age as { years: number }).years);
        assert.equals('60 歲', old.age.text.fallback);
        assert.equals('文', old.specialty);
        assert.equals(false, 'nearOldBadge' in old, '卡片不應有年事已高欄位');
        assert.notContains(JSON.stringify(old), '年事已高', '卡片資料不應含「年事已高」');

        const young = viewOf(stateWith([retired('R-YOUNG', 40)])).cards[0];
        assert.equals('40 歲', young.age.text.fallback);
    });

    suite.test('年事已高文字不出現在畫面資料與預設文字表中', () => {
        const views = [
            viewOf(stateWith([gacha('G-1'), retired('R-OLD', 60), retired('R-OLD2', 70)])),
            viewOf(stateWith([retired('R-OLD', 60)])),
        ];
        for (const v of views) assert.notContains(JSON.stringify(v), '年事已高', '畫面資料不應含「年事已高」');
        for (const value of Object.values(ACADEMY_REPLACEMENT_NOTICE_FALLBACK_ZH_TW)) {
            assert.notContains(value, '年事已高', `預設文字不應含「年事已高」：${value}`);
        }
    });

    suite.test('沒有人選：顯示代課提示 key，且下方只有「先請代課」按鈕', () => {
        const state = stateWith([]);
        const v = viewOf(state);
        assert.lengthEquals(0, v.cards);
        assert.isTrue(v.hint !== null, '沒有人選應有代課提示');
        assert.equals(NOTICE_HINT_SUBSTITUTE_KEY, v.hint!.key);
        assert.equals('可讓武將退役來教，或從轉蛋取得教官卡', v.hint!.fallback);
        assert.lengthEquals(1, v.bottomButtons);
        assert.equals('SUBSTITUTE', v.bottomButtons[0].action);
        assert.equals('先請代課', v.bottomButtons[0].label.fallback);
    });

    suite.test('有人選：沒有代課提示，下方為「先請代課」與「晚點再說」，每張卡有「請這位來」', () => {
        const v = viewOf(stateWith([gacha('G-1')]));
        assert.equals(null, v.hint);
        assertJson(['SUBSTITUTE', 'DEFER'], buttonActions(v.bottomButtons));
        assert.equals('晚點再說', v.bottomButtons[1].label.fallback);
        assert.equals('link', v.bottomButtons[1].style);
        assert.equals('PICK', v.cards[0].pickButton.action);
        assert.equals('G-1', v.cards[0].pickButton.teacherId);
        assert.equals('請這位來', v.cards[0].pickButton.label.fallback);
    });

    suite.test('人選最多 3 張，順序與 pickAcademyReplacementTeachers 一致', () => {
        const candidates: ReplacementCandidateInput[] = [
            retired('R-2', 58), gacha('G-9'), retired('R-1', 61), gacha('G-2'), retired('R-3', 70),
        ];
        const v = viewOf(stateWith(candidates));
        const expected = pickAcademyReplacementTeachers({ candidates, departedTeacherId: 'D-1' }).teachers.map(t => t.id);
        assert.lengthEquals(3, v.cards);
        assertJson(expected.slice(0, 3), v.cards.map(c => c.teacherId));
        assertJson(['G-2', 'G-9', 'R-1'], v.cards.map(c => c.teacherId));
    });

    suite.test('標題為中性 key 與文案：先生的位子空出來了（不寫死因）', () => {
        const v = viewOf(stateWith([gacha('G-1')]));
        assert.equals(NOTICE_TITLE_KEY, v.title.key);
        assert.equals('先生的位子空出來了', v.title.fallback);
    });

    suite.test('告示開關：未決定時顯示；請人後關閉；晚點再說後關閉且亮紅點', () => {
        const opened = stateWith([gacha('G-1')]);
        assert.isTrue(isAcademyReplacementNoticeOpen(opened));
        assert.isFalse(academyReplacementRedDot(opened), '跳出告示的當回合不亮紅點');

        const picked = applyAcademyReplacementChoice(opened, { kind: 'PICK', teacherId: 'G-1' });
        assert.isFalse(isAcademyReplacementNoticeOpen(picked));
        assert.equals(null, buildAcademyReplacementNoticeView(picked, '張三'));

        const deferred = applyAcademyReplacementChoice(opened, { kind: 'DEFER' });
        assert.isFalse(isAcademyReplacementNoticeOpen(deferred));
        assert.isTrue(academyReplacementRedDot(deferred), '晚點再說後應亮紅點');
    });

    suite.test('先請代課（有人選）後關閉，且不亮紅點', () => {
        const opened = stateWith([gacha('G-1')]);
        const btn = viewOf(opened).bottomButtons.find(b => b.action === 'SUBSTITUTE')!;
        const next = applyNoticeButton(opened, btn);
        assert.isFalse(isAcademyReplacementNoticeOpen(next));
        assert.isFalse(academyReplacementRedDot(next));
    });

    suite.test('沒有人選按「先請代課」後關閉，不亮紅點', () => {
        const opened = stateWith([]);
        assert.isTrue(isAcademyReplacementNoticeOpen(opened), '沒有人選的代課告示應顯示');
        const next = applyNoticeButton(opened, viewOf(opened).bottomButtons[0]);
        assert.isFalse(isAcademyReplacementNoticeOpen(next));
        assert.isFalse(academyReplacementRedDot(next));
    });

    suite.test('點擊轉發：按鈕對應流程選擇', () => {
        const v = viewOf(stateWith([gacha('G-1')]));
        assertJson({ kind: 'PICK', teacherId: 'G-1' }, choiceOfNoticeButton(v.cards[0].pickButton));
        assertJson({ kind: 'SUBSTITUTE' }, choiceOfNoticeButton(v.bottomButtons[0]));
        assertJson({ kind: 'DEFER' }, choiceOfNoticeButton(v.bottomButtons[1]));
    });

    suite.test('說明文字不解釋原因：除標題外，預設文字不含「老」「不會」「會老」', () => {
        const texts: string[] = [];
        const views = [
            viewOf(stateWith([gacha('G-1'), retired('R-OLD', 60)])),
            viewOf(stateWith([])),
        ];
        for (const v of views) {
            for (const c of v.cards) {
                if (c.caption) texts.push(c.caption.fallback);
                texts.push(c.age.text.fallback);
                texts.push(c.pickButton.label.fallback);
            }
            if (v.hint) texts.push(v.hint.fallback);
            for (const b of v.bottomButtons) texts.push(b.label.fallback);
        }
        for (const key of Object.keys(ACADEMY_REPLACEMENT_NOTICE_FALLBACK_ZH_TW)) {
            if (key === NOTICE_TITLE_KEY) continue;
            texts.push(ACADEMY_REPLACEMENT_NOTICE_FALLBACK_ZH_TW[key]);
        }
        for (const t of texts) {
            assert.notContains(t, '老', `說明文字不應含「老」：${t}`);
            assert.notContains(t, '不會', `說明文字不應含「不會」：${t}`);
            assert.notContains(t, '會老', `說明文字不應含「會老」：${t}`);
        }
        const title = viewOf(stateWith([gacha('G-1')])).title.fallback;
        for (const bad of ['死', '老', '去世', '退役']) assert.notContains(title, bad, `標題不應含「${bad}」：${title}`);
    });

    return suite;
}
