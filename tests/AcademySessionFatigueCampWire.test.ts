/**
 * AcademySessionFatigueCampWire.test.ts — 學府訓練畫面接上疲勞、同校訓練加成、夏訓期間提示（PROG-2-12503）。
 */
import { assert, TestSuite } from './TestRunner';
import { academyFatigueText, sessionView, type SessionViewModel } from '../assets/scripts/ui/core/AcademyFlowView';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_FATIGUE_RULES } from '../assets/scripts/core/systems/nurture/AcademyFatigue';
import { SAME_SCHOOL_BOND_MIN, SAME_SCHOOL_BONUS_PCT } from '../assets/scripts/core/systems/nurture/AcademySameSchoolTraining';
import { startSummerCamp, summerCampStartTurn } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { YINGCHUAN_GIMMICK, yingchuanStateOf } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 300, lea: 260, int: 420, pol: 180, cha: 90 },
    }, YINGCHUAN_GIMMICK);
}

function view(s: AcademyStateSnapshot): ReturnType<typeof sessionView> {
    return sessionView({ snapshot: s, childName: 'k', mode: 'idle', settle: null, notice: '', pickedCards: [] } as unknown as SessionViewModel);
}

export function createAcademySessionFatigueCampWireSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionFatigueCampWire (疲勞／同校／夏訓畫面 PROG-2-12503)');

    suite.test('疲勞：沒連續訓練不顯示；達警告與過度門檻顯示對應文字', () => {
        assert.equals('', academyFatigueText((k) => k, undefined));
        assert.equals('', academyFatigueText((k) => k, { consecutiveTraining: 0 }));
        const s = fresh();
        s.academyFatigue = { consecutiveTraining: ACADEMY_FATIGUE_RULES.exhaustedAfterTrainingTurns };
        const energy = view(s).texts.acSessEnergy;
        assert.isTrue(energy.includes('疲勞過度'), energy);
        assert.isTrue(energy.includes(String(ACADEMY_FATIGUE_RULES.exhaustedAfterTrainingTurns)), energy);
        s.academyFatigue = { consecutiveTraining: ACADEMY_FATIGUE_RULES.warnAfterTrainingTurns };
        assert.isTrue(view(s).texts.acSessEnergy.includes('該休息了'));
    });

    suite.test('同校訓練：教官好感達門檻才顯示加成倍率', () => {
        const s = fresh();
        const g = yingchuanStateOf(s);
        if (g.mentors.length === 0) g.mentors.push({ id: 'm1', name: '司馬徽', bond: 0 } as unknown as (typeof g.mentors)[number]);
        g.mentors[0].bond = Math.max(0, SAME_SCHOOL_BOND_MIN - 1);
        assert.isFalse(view(s).texts.acSessMentors.includes('同校加成'));
        g.mentors[0].bond = SAME_SCHOOL_BOND_MIN;
        const text = view(s).texts.acSessMentors;
        assert.isTrue(text.includes(`同校加成 ×${(SAME_SCHOOL_BONUS_PCT / 100).toFixed(2)}`), text);
    });

    suite.test('夏訓期間：顯示剩餘回合與外出事件次數；沒開夏訓不顯示', () => {
        const s = fresh();
        s.currentTurn = summerCampStartTurn();
        assert.isFalse(view(s).texts.acSessPhase.includes('外出事件剩'));
        const camp = startSummerCamp('BALANCED');
        s.summerCamp = camp;
        const v = view(s);
        assert.isTrue(v.texts.acSessPhase.includes(`外出事件剩 ${camp.outingEventsLeft} 次`), v.texts.acSessPhase);
        assert.isTrue(v.actives.acSummerStatus === true);
    });

    suite.test('新文案 key 四語系齊全', () => {
        const keys = ['summer_hint', 'fatigue.NONE', 'fatigue.WARN', 'fatigue.EXHAUSTED', 'same_school'].map((k) => `ui.academy.flow.sess.${k}`);
        for (const dict of [zhTW, zhCN, en, ja] as unknown as Record<string, string>[]) {
            for (const k of keys) assert.isTrue(typeof dict[k] === 'string' && dict[k].includes('{0}'), k);
        }
    });

    return suite;
}
