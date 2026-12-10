/**
 * AcademyEventView.test.ts — 季事件／校內事件共用彈窗（PROG-2-11342）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    ACADEMY_EVENT_BUTTONS,
    ACADEMY_EVENT_FALLBACK_ZH_TW,
    academyEventEffectText,
    academyEventSeasonIndex,
    academyEventView,
    schoolEventData,
    seasonEventData,
    seasonEventDataById,
    type AcademyEventData,
    type SchoolEventDefLike,
} from '../assets/scripts/ui/core/AcademyEventView';

const SPEC_DIR = path.resolve(__dirname, '../assets/resources/ui-spec');
const SCHOOL_PATH = path.resolve(__dirname, '../assets/resources/data/life-school-random-events.json');
const identity = (key: string): string => key;

interface LayoutNode {
    type: string;
    id?: string;
    skinSlot?: string;
    styleSlot?: string;
    widget?: Record<string, number | string>;
    children?: LayoutNode[];
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function allNodes(node: LayoutNode): LayoutNode[] {
    return [node, ...(node.children ?? []).reduce<LayoutNode[]>((out, c) => out.concat(allNodes(c)), [])];
}

function eventWith(count: number): AcademyEventData {
    return {
        source: 'season', id: 'SE_TEST', title: '標題', description: '敘述',
        options: Array.from({ length: count }, (_, i) => ({ id: `O${i}`, label: `選項${i}`, moodDelta: 1 })),
    };
}

export function createAcademyEventViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyEventView (學府事件彈窗)');
    const layout = readJson<{ root: LayoutNode }>(path.join(SPEC_DIR, 'layouts/academy-event-main.json'));
    const nodes = allNodes(layout.root);
    const ids = new Set(nodes.map((n) => n.id).filter((id): id is string => !!id));

    suite.test('兩個選項只開置中那一列，三個選項只開三欄那一列', () => {
        const duo = academyEventView({ event: eventWith(2), turn: 5 }, identity);
        assert.equals('eventDuo0,eventDuo1', ACADEMY_EVENT_BUTTONS.filter((b) => duo.actives[b.buttonId]).map((b) => b.buttonId).join(','), '兩選項');
        assert.equals('選項1', duo.texts.eventDuo1Label, '第二個選項文字');
        const trio = academyEventView({ event: eventWith(3), turn: 5 }, identity);
        assert.equals('eventTrio0,eventTrio1,eventTrio2', ACADEMY_EVENT_BUTTONS.filter((b) => trio.actives[b.buttonId]).map((b) => b.buttonId).join(','), '三選項');
        assert.isTrue(trio.enabled.eventTrio2 === true && trio.enabled.eventDuo0 === false, '可按狀態');
    });

    suite.test('置中列左右對稱', () => {
        const duo0 = nodes.find((n) => n.id === 'eventDuo0')?.widget ?? {};
        const duo1 = nodes.find((n) => n.id === 'eventDuo1')?.widget ?? {};
        assert.equals(String(duo0.left), String(duo1.right), '左右留白相同');
    });

    suite.test('View 輸出的節點 id 全部在版面裡', () => {
        const view = academyEventView({ event: eventWith(3), turn: 1, age: 16, childName: '阿斗' }, identity);
        const missing = [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled)].filter((id) => !ids.has(id));
        assert.equals('', missing.join(','), '缺少的節點');
    });

    suite.test('版面用到的 skin 槽位都有定義，且 screen 指向本版面', () => {
        const skin = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC_DIR, 'skins/academy-event-default.json'));
        const missing = nodes.map((n) => n.skinSlot ?? n.styleSlot).filter((s): s is string => !!s && !skin.slots[s]);
        assert.equals('', missing.join(','), '缺少的槽位');
        const screen = readJson<{ layout: string; skin: string }>(path.join(SPEC_DIR, 'screens/academy-event-screen.json'));
        assert.equals('academy-event-main', screen.layout, 'layout');
        assert.equals('academy-event-default', screen.skin, 'skin');
    });

    suite.test('預估效果只寫方向，零不列，校內事件的屬性名也認得', () => {
        assert.equals('預估效果：智 +、政 +、心情 -', academyEventEffectText({ id: 'A', label: '', statDelta: { int: 3, pol: 2 }, moodDelta: -6 }, identity), '季事件');
        assert.equals('預估效果：武 +、教官好感 +', academyEventEffectText({ id: 'x', label: '', statDelta: { martial: 3 }, mentorBondDelta: { zhao_yun: 6 } }, identity), '校內事件');
        assert.equals('預估效果：沒有明顯變化', academyEventEffectText({ id: 'B', label: '', statDelta: {}, moodDelta: 0 }, identity), '無變化');
    });

    suite.test('季節膠囊依回合換季，沒有年齡時藏起膠囊', () => {
        assert.equals('0,0,1,3,3', [1, 9, 10, 36, 99].map(academyEventSeasonIndex).join(','), '季序');
        const view = academyEventView({ event: eventWith(2), turn: 23 }, identity);
        assert.equals('秋季', view.texts.eventSeason, '第 23 回合');
        assert.isTrue(view.actives.eventAgeChip === false, '無年齡');
        assert.equals('16 歲', academyEventView({ event: eventWith(2), turn: 1, age: 16 }, identity).texts.eventAge, '年齡');
    });

    suite.test('季事件池每一件都有專屬敘述、標題與選項文字', () => {
        for (const def of ACADEMY_GROWTH_RULES.seasonEvent.pool) {
            const data = seasonEventData(def, identity);
            assert.isTrue(data.description !== ACADEMY_EVENT_FALLBACK_ZH_TW['ui.academy.event.desc_default'], `${def.id} 缺敘述`);
            assert.isTrue([data.title, ...data.options.map((o) => o.label)].every((s) => !!s && s.indexOf('ui.') !== 0), `${def.id} 露出 key`);
        }
        assert.isTrue(seasonEventDataById('SE_NOPE', identity) === null, '查無回 null');
    });

    suite.test('尚未收錄的季事件用資料字與通用敘述', () => {
        const data = seasonEventData({ id: 'SE_NEW', title: '新事件', options: [{ id: 'A', label: '好' }, { id: 'B', label: '不好' }] }, identity);
        assert.equals('新事件', data.title, '標題');
        assert.equals('不好', data.options[1].label, '選項');
        assert.equals(ACADEMY_EVENT_FALLBACK_ZH_TW['ui.academy.event.desc_default'], data.description, '敘述');
    });

    suite.test('校內事件取語系文字，[待校] 占位退回繁中', () => {
        const def = readJson<{ events: SchoolEventDefLike[] }>(SCHOOL_PATH).events[0];
        const data = schoolEventData(def, 'en');
        assert.equals(def.title['zh-TW'], data.title, '標題');
        assert.equals(def.description['zh-TW'], data.description, '敘述');
        const view = academyEventView({ event: data, turn: 7 }, identity);
        assert.equals('學', view.texts.eventSeal, '朱印');
        assert.isTrue(view.actives.eventIllustSchool === true && view.actives.eventIllustSeason === false, '插圖');
    });

    return suite;
}
