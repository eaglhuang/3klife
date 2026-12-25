import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_SCHOOL_EVENTS,
    ACADEMY_SCHOOL_EVENT_ERRORS,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import {
    selectEligibleSchoolEvents,
    settleSchoolEvent,
    type SchoolEventContext,
} from '../assets/scripts/core/systems/nurture/AcademySchoolEventEngine';
import { chronicleDetailText } from '../assets/scripts/ui/core/AcademyChronicleText';

const campus = ACADEMY_SCHOOL_EVENTS.filter((e) => e.id.startsWith('acad_'));
const byId = (id: string) => campus.find((e) => e.id === id)!;

function ctx(over: Partial<SchoolEventContext> = {}): SchoolEventContext {
    return {
        season: 'spring', age: 16, childOrigin: null, doneEventIds: [], mentorBond: {},
        stats: { str: 50, lea: 50, int: 60, pol: 50, cha: 40 }, mood: 45, ...over,
    };
}

export function createAcademyCampusEventSuite(): TestSuite {
    const suite = new TestSuite('AcademyCampusEvent (學府校園事件 30 則)');

    suite.test('30 則全部解析成功', () => {
        assert.equals(0, ACADEMY_SCHOOL_EVENT_ERRORS.length, ACADEMY_SCHOOL_EVENT_ERRORS.join('；'));
        assert.equals(30, campus.length);
    });

    suite.test('屬性不低於平均＝成功加點，低於平均＝失敗', () => {
        const win = settleSchoolEvent(byId('acad_01'), 'int', ctx());
        assert.isTrue(win.succeeded === true);
        assert.equals(62, win.stats.int);
        const lose = settleSchoolEvent(byId('acad_01'), 'cha', ctx());
        assert.isTrue(lose.succeeded === false);
        assert.equals(40, lose.stats.cha, '普通結果不加不減');
        assert.equals(60, settleSchoolEvent(byId('acad_02'), 'int', ctx({ stats: { str: 60, lea: 60, int: 60, pol: 50, cha: 90 } })).stats.int, '普通');
        assert.equals(29, settleSchoolEvent(byId('acad_02'), 'pol', ctx({ stats: { str: 50, lea: 50, int: 50, pol: 30, cha: 50 } })).stats.pol, '壞結果 -1');
    });

    suite.test('絕好調時指定事件必定成功', () => {
        const weak = { str: 30, lea: 50, int: 60, pol: 50, cha: 40 };
        assert.isTrue(settleSchoolEvent(byId('acad_19'), 'str', ctx({ stats: weak, mood: 90 })).succeeded === true);
        assert.isTrue(settleSchoolEvent(byId('acad_19'), 'str', ctx({ stats: weak, mood: 45 })).succeeded === false);
    });

    suite.test('風華祭前只在秋季；接續事件要先完成前一則', () => {
        const ids = (over: Partial<SchoolEventContext>) => selectEligibleSchoolEvents(campus, ctx(over)).map((e) => e.id);
        assert.isTrue(ids({ season: 'spring' }).indexOf('acad_23') < 0);
        assert.isTrue(ids({ season: 'autumn' }).indexOf('acad_23') >= 0);
        assert.isTrue(ids({ season: 'autumn' }).indexOf('acad_22') < 0);
        assert.isTrue(ids({ season: 'autumn', doneEventIds: ['acad_21'] }).indexOf('acad_22') >= 0);
    });

    suite.test('紀事存語系鍵，缺譯顯示繁中', () => {
        const event = byId('acad_01');
        const text = chronicleDetailText({
            turn: 7, title: '', description: 'ui.academy.chronicle.desc.event_pair',
            descArgs: [event.titleKey!, event.options[0].check!.success.textKey],
        });
        assert.contains(text, '講堂裡的連環點頭');
        assert.contains(text, '順勢答出剛才重點');
    });

    return suite;
}
