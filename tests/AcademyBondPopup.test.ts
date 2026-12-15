/**
 * AcademyBondPopup 單元測試：彈窗資料模型、只列非零數值、不改輸入、排隊順序、一次只顯示一個、後備文字齊全。
 * 對應卡 PROG-2-12332（羈絆彈窗，純邏輯，尚未接入 AcademyFlowController）。
 */
import { assert, TestSuite } from './TestRunner';
import type { BondChainStep } from '../assets/scripts/core/systems/nurture/AcademySupportBondChain';
import {
    ACADEMY_BOND_POPUP_FALLBACK_ZH_TW,
    ACADEMY_BOND_POPUP_HEADING_KEY,
    ACADEMY_BOND_POPUP_STATS_TITLE_KEY,
    ACADEMY_BOND_POPUP_NO_STATS_KEY,
    ACADEMY_BOND_POPUP_STAT_ENTRY_KEY,
    ACADEMY_BOND_POPUP_CLOSE_KEY,
    buildAcademyBondPopupModel,
    enqueueBondPopups,
    popShowable,
    type AcademyBondPopupEntry,
    type AcademyBondPopupMentor,
    type AcademyBondPopupModel,
} from '../assets/scripts/core/systems/nurture/AcademyBondPopup';

function makeStep(eventId: string, statGain: BondChainStep['statGain'], bondGain = 5): BondChainStep {
    return {
        eventId,
        level: 1,
        titleKey: `ui.academy.bondchain.${eventId}.title`,
        bodyKey: `ui.academy.bondchain.${eventId}.body`,
        statGain,
        bondGain,
    };
}

const MENTOR: AcademyBondPopupMentor = { cardId: 'SUP_SIMA_HUI', bondKey: 'SUP_SIMA_HUI' };

function entry(eventId: string, statGain: BondChainStep['statGain']): AcademyBondPopupEntry {
    return { step: makeStep(eventId, statGain), mentor: MENTOR };
}

function modelOf(eventId: string): AcademyBondPopupModel {
    return buildAcademyBondPopupModel(makeStep(eventId, { int: 3 }), MENTOR);
}

export function createAcademyBondPopupSuite(): TestSuite {
    const suite = new TestSuite('AcademyBondPopup');

    suite.test('模型欄位取自事件與支援卡：eventId、mentorId、頭像、台詞、羈絆、關閉鈕', () => {
        const step = makeStep('BONDEVT_SIMA_HUI_1', { int: 3 }, 5);
        const m = buildAcademyBondPopupModel(step, MENTOR);
        assert.equals('BONDEVT_SIMA_HUI_1', m.eventId, 'eventId');
        assert.equals('SUP_SIMA_HUI', m.mentorId, 'mentorId');
        assert.equals('SUP_SIMA_HUI', m.portraitKey, '未指定頭像鍵時用 cardId');
        assert.equals(step.bodyKey, m.lineKey, '台詞鍵取 bodyKey');
        assert.equals(5, m.bondDelta, 'bondDelta 取 bondGain');
        assert.equals(ACADEMY_BOND_POPUP_CLOSE_KEY, m.closeKey, '關閉鈕鍵');

        const withPortrait = buildAcademyBondPopupModel(step, { ...MENTOR, portraitKey: 'avatar_sima_hui' });
        assert.equals('avatar_sima_hui', withPortrait.portraitKey, '指定頭像鍵時採用指定值');
    });

    suite.test('數值變化只列非零的五維，順序為 武統智政魅', () => {
        const m = buildAcademyBondPopupModel(
            makeStep('E1', { cha: 2, str: 1, pol: 0, int: 3, lea: -1 }),
            MENTOR,
        );
        const stats = m.statRows.map((r) => `${r.stat}:${r.delta}`).join(',');
        assert.equals('str:1,lea:-1,int:3,cha:2', stats, '依 str/lea/int/pol/cha 排序且略過 0');
    });

    suite.test('沒有數值變化時 statRows 為空，彈窗不列數值', () => {
        const m = buildAcademyBondPopupModel(makeStep('E2', {}), MENTOR);
        assert.equals(0, m.statRows.length, '空 statGain → 無數值列');
        const zero = buildAcademyBondPopupModel(makeStep('E3', { str: 0, int: 0 }), MENTOR);
        assert.equals(0, zero.statRows.length, '全為 0 → 無數值列');
    });

    suite.test('建立模型不修改傳入的事件與支援卡', () => {
        const step = makeStep('E4', { int: 3, str: 0 }, 5);
        const mentor: AcademyBondPopupMentor = { ...MENTOR, portraitKey: 'p' };
        const stepBefore = JSON.stringify(step);
        const mentorBefore = JSON.stringify(mentor);
        buildAcademyBondPopupModel(step, mentor);
        assert.equals(stepBefore, JSON.stringify(step), 'step 未被改動');
        assert.equals(mentorBefore, JSON.stringify(mentor), 'mentor 未被改動');
    });

    suite.test('排隊保留輸入順序，且回傳新佇列、不改舊佇列', () => {
        const q0: AcademyBondPopupModel[] = [modelOf('Q_OLD')];
        const before = JSON.stringify(q0);
        const q1 = enqueueBondPopups(q0, [entry('Q_A', {}), entry('Q_B', { int: 1 })]);
        assert.equals(before, JSON.stringify(q0), '舊佇列未被改動');
        assert.notEquals(q0, q1, '回傳新陣列');
        assert.equals('Q_OLD,Q_A,Q_B', q1.map((m) => m.eventId).join(','), '舊項目在前，新項目依輸入順序');
    });

    suite.test('一次只顯示一個：popShowable 取第一筆，其餘留在 rest', () => {
        const q = enqueueBondPopups([], [entry('S_1', {}), entry('S_2', {}), entry('S_3', {})]);
        const first = popShowable(q);
        assert.equals('S_1', first.current?.eventId ?? '', '先顯示第一筆');
        assert.equals('S_2,S_3', first.rest.map((m) => m.eventId).join(','), 'rest 為其後全部');
        const second = popShowable(first.rest);
        assert.equals('S_2', second.current?.eventId ?? '', '下一輪才顯示第二筆');
        assert.equals(1, second.rest.length, '剩一筆');
    });

    suite.test('空佇列不顯示任何彈窗', () => {
        const r = popShowable([]);
        assert.isTrue(r.current === null, 'current 為 null');
        assert.equals(0, r.rest.length, 'rest 為空');
    });

    suite.test('popShowable 不修改輸入佇列', () => {
        const q = enqueueBondPopups([], [entry('P_1', {}), entry('P_2', {})]);
        const before = JSON.stringify(q);
        popShowable(q);
        assert.equals(before, JSON.stringify(q), '輸入佇列未變');
    });

    suite.test('後備繁中文字齊全：彈窗會用到的每個鍵都有值', () => {
        const keys = [
            ACADEMY_BOND_POPUP_HEADING_KEY,
            ACADEMY_BOND_POPUP_STATS_TITLE_KEY,
            ACADEMY_BOND_POPUP_NO_STATS_KEY,
            ACADEMY_BOND_POPUP_STAT_ENTRY_KEY,
            ACADEMY_BOND_POPUP_CLOSE_KEY,
            'ui.academy.summercampview.stat.str',
            'ui.academy.summercampview.stat.lea',
            'ui.academy.summercampview.stat.int',
            'ui.academy.summercampview.stat.pol',
            'ui.academy.summercampview.stat.cha',
        ];
        for (const key of keys) {
            const text = ACADEMY_BOND_POPUP_FALLBACK_ZH_TW[key];
            assert.isTrue(typeof text === 'string' && text.length > 0, `缺後備文字：${key}`);
        }
        assert.equals(ACADEMY_BOND_POPUP_CLOSE_KEY, buildAcademyBondPopupModel(makeStep('F', {}), MENTOR).closeKey, '模型用的關閉鍵即為上列鍵');
    });

    return suite;
}
