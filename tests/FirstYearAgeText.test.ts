// @spec-source → docs/reports/first-year-text-gate-1228b.md（第 1、2、4～10、12、13 項）
import { TestSuite, assert } from './TestRunner';
import { isNpcLineBlocked, setHouseholdAdultSource } from '../assets/scripts/core/systems/AdultGate';
import { PasserbyLineService } from '../assets/scripts/core/dialogue/PasserbyLineService';
import { workEnterText, workResultText, workRewardExtra } from '../assets/scripts/ui/life/LifeWorkButtonPlan';
import { LIFE_WORK_ENTER_ZH, workZhOf } from '../assets/scripts/ui/life/cocos/LifeWorkZh';
import { workWageNotice } from '../assets/scripts/core/reward/RewardScreenLogic';
import { createEmptyYear1GoalsState, getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { FIRST_YEAR_ZH, firstYearGoalTable, withFirstYearZh } from '../assets/scripts/core/systems/FirstYearGoals';
import { Year1GoalsController } from '../assets/scripts/ui/core/Year1GoalsController';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import { withRegionCards } from '../assets/scripts/core/outing/OutingRegionEvents';
import { planVolunteers } from '../assets/scripts/core/mission/MissionVolunteer';
import { blocksOf } from '../assets/scripts/core/mission/MissionFitness';
import { seasonNewsSpokenLine } from '../assets/scripts/core/systems/SeasonNews';
import { venueActionFor, VenueAction } from '../assets/scripts/ui/life/StreetCharPopupModel';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import outingCards from '../assets/resources/data/outing-cards.json';
import popupJson from '../assets/resources/data/street-char-popup.json';

/** 跑 seeds 個修業期，回報抽到過的季事件、校內事件的可選項 */
function academyRuns(childAge: number | undefined, seeds: number): { seasonEvents: Set<string>; options: Set<string> } {
    const seasonEvents = new Set<string>();
    const options = new Set<string>();
    for (let i = 0; i < seeds; i++) {
        let s: AcademyStateSnapshot = createAcademySnapshot({
            worldSeed: `age-${i}`, clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 48,
            initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 }, controlMode: AcademyControlMode.MANUAL,
            ...(childAge === undefined ? {} : { childAge }),
        });
        for (let guard = 0; !s.graduated && guard < 300; guard++) {
            if (s.seasonEventPending) seasonEvents.add(s.seasonEventPending);
            if (s.pendingInterrupt === 'SCHOOL_EVENT') for (const o of s.interruptOptions) options.add(`${s.schoolEventPending}:${o}`);
            s = s.pendingInterrupt
                ? resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: s.interruptOptions[0] })
                : resolveAcademyAction(s, { actionType: 'REST' });
        }
    }
    return { seasonEvents, options };
}

export function createFirstYearAgeTextSuite(): TestSuite {
    const suite = new TestSuite('FirstYearAgeText（第一年文字與年齡閘）');

    suite.test('店主、路人：當家未成年或年齡不明不邀酒，整組都是酒就不出聲', async () => {
        const file = { p: { normal: { greet: ['坐下喝一杯？', '進來歇歇腳吧？'], idle: ['喝碗熱酒'] } } };
        const make = () => new PasserbyLineService({
            loader: { load: async () => file, release: () => undefined }, locale: () => 'en', random: () => 0, blocked: isNpcLineBlocked,
        });
        const who = { id: 'x', occupation: 'tavern_owner', seed: 0 };
        for (const source of [null, () => false]) {
            setHouseholdAdultSource(source);
            const service = make();
            service.open();
            assert.equals('進來歇歇腳吧？', await service.line(who, 'greet', 'normal'));
            assert.equals(null, await service.line(who, 'idle', 'normal'));
        }
        setHouseholdAdultSource(() => true);
        const adult = make();
        adult.open();
        assert.equals('坐下喝一杯？', await adult.line(who, 'greet', 'normal'));
        setHouseholdAdultSource(null);
    });

    suite.test('行會雜差寫銀兩、不寫私房錢；一般打工照舊', () => {
        const zh = (k: string) => LIFE_WORK_ENTER_ZH[k] ?? workZhOf(k);
        assert.equals('打工賺錢\n工錢15銀兩 剩1次', workEnterText('mkt_guild', 1, zh, 15));
        const r = { venueId: 'mkt_guild', grade: 'ok', gold: 15, lineKey: 'x' } as never;
        assert.equals('趙雲領到工錢 15 銀兩，收進家裡', workResultText(r, '趙雲', workZhOf).status);
        const notice = workWageNotice('zhao-yun', '趙雲', 15, workRewardExtra(r, '趙雲', workZhOf))!;
        assert.equals(15, notice.amounts.silver);
        assert.isTrue(!notice.items);
        const other = workWageNotice('zhao-yun', '趙雲', 15, workRewardExtra({ ...(r as object), venueId: 'mkt_smithy' } as never, '趙雲', workZhOf))!;
        assert.equals('趙雲', other.items![0].who);
    });

    suite.test('目標牌：歲末句不重複、招牌用公會', () => {
        const state = createEmptyYear1GoalsState();
        state.completed.push('y1_first_affairs', 'y1_meet_youths', 'y1_first_talk', 'y1_first_friend', 'y1_first_recruit');
        const table = firstYearGoalTable(getYear1GoalTable(), 4);
        const view = (done: string[]) => new Year1GoalsController({
            session: { year1Goals: { ...state, completed: done }, currentYear: table.year, hasNurtureChild: false, markYear1GoalClaimed: async () => undefined, excludeFromYearSilverIncome: () => undefined },
            claim: async () => ({ ok: false } as never), t: withFirstYearZh((k: string, ...a: string[]) => (k === 'year1.panel.next' ? a[0] : k)),
            toast: () => undefined, table, focusSeason: () => 4,
        }).getView();
        const all = table.goals.map((g) => g.id);
        const yearEnd = table.goals.find((g) => g.actionKey === 'year1.first.year_end.action_v2')!;
        // 只剩歲末結算時，目標牌改提送年禮；歲末原句仍留在文字表
        assert.equals('到店裡做一件手藝，點少年選「送禮」，再推進季節', view(all.filter((id) => id !== yearEnd.id)).nextActionText);
        assert.equals('過完冬天，看歲末典禮', FIRST_YEAR_ZH[yearEnd.actionKey]);
        assert.isTrue(Object.keys(FIRST_YEAR_ZH).every((k) => !/行會/.test(FIRST_YEAR_ZH[k])));
    });

    suite.test('出巡：未成年沒有陣前飲酒與拚酒，成年照舊', () => {
        const pool = OutingCardPool.fromJson(outingCards);
        const minor = withRegionCards(pool, '無此地', false);
        for (const id of ['H05', 'H06', 'T10']) assert.isTrue(!minor.get(id) && !!withRegionCards(pool, '無此地', true).get(id), id);
        assert.equals('B,C', minor.get('S05')!.options.map((o) => o.key).join(','));
    });

    suite.test('結緣任務：年齡不明或未成年不能接，其他任務不受影響', () => {
        const g = { block: [], vitality: 100 } as never;
        assert.equals('underage', blocksOf(g, 0, 'romance').join(','));
        assert.equals('', blocksOf({ ...(g as object), adult: true } as never, 0, 'romance').join(','));
        assert.equals('', blocksOf(g, 0, 'military').join(','));
        const def = { theme: 'romance', requirement: { keyStats: { cha: 1 } } } as never;
        const pick = (adult?: boolean) => planVolunteers({
            season: 1, saveSeed: 1, missions: [{ id: 'm', def }], eagerIds: new Set(['a']),
            generals: [{ id: 'a', block: [], stats: { cha: 100 }, ...(adult ? { adult } : {}) } as never],
            tuning: { perSeason: 1, perGeneralPerSeason: 1, thresholds: { cha: 1 } } as never,
        }).size;
        assert.equals('0,1', `${pick()},${pick(true)}`);
    });

    suite.test('季末小報：未成年不講慶功酒，改講同一人的固定句', () => {
        const quip = { key: 'q', fallback: '慶功酒應該能多斟半碗吧。' };
        const line = seasonNewsSpokenLine('nobody', 'good', { type: 'Loyal' } as never, (k) => k, 1, quip);
        assert.isTrue(line.length > 0 && line.indexOf('酒') < 0, line);
    });

    suite.test('街上點人：當家或對方未成年沒有「請他喝一杯」', () => {
        const actions = popupJson.venueActions as unknown as Record<string, VenueAction>;
        assert.equals(actions.default.key, venueActionFor(actions, 'mkt_tavern')!.key);
        assert.equals('請他喝一杯', venueActionFor(actions, 'mkt_tavern', true)!.zh);
    });

    suite.test('學府：未成年不抽釀酒事件、沒有問初戀的選項；成年照舊', () => {
        const minor = academyRuns(16, 400);
        assert.isTrue(!minor.seasonEvents.has('SE_AUTUMN_OSMANTHUS'));
        assert.isTrue(minor.options.has('school_rnd_30:tell_funny'), '樣本要抽到圍爐事件');
        assert.isTrue(!minor.options.has('school_rnd_30:ask_back'));
        const adult = academyRuns(18, 400);
        assert.isTrue(adult.seasonEvents.has('SE_AUTUMN_OSMANTHUS'));
        assert.isTrue(adult.options.has('school_rnd_30:ask_back'));
    });

    return suite;
}
