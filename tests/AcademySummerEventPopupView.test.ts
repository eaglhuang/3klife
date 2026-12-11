/**
 * AcademySummerEventPopupView — 夏訓事件彈窗（標題、內容、數值變化、心情變化、確定關閉、版面與四語系）
 *
 * 涵蓋：標題與內容取自事件池鍵、數值變化只列非零且依武統智政魅排序、心情變化符號、
 * 無數值變化時的文案、按確定只呼叫一次 onClose、每個節點 id 都在版面裡、版面與 skin 槽齊全、
 * 事件池每則標題與內容在 zh-TW 分檔都有字、彈窗文案四語系齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SUMMER_EVENT_POPUP_FALLBACK_ZH_TW,
    academySummerEventPopupView,
    buildAcademySummerEventPopupModel,
    confirmAcademySummerEventPopup,
    type AcademySummerEventPopupModel,
} from '../assets/scripts/ui/core/AcademySummerEventPopupView';
import type { AcademySummerEventPick } from '../assets/scripts/core/systems/nurture/AcademySummerEventPicker';

const RES = path.resolve(__dirname, '../assets/resources');
const SPEC = path.join(RES, 'ui-spec');
const I18N_PARTS = path.join(RES, 'i18n/parts');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const POPUP_KEYS = [
    'ui.academy.summerpopup.heading',
    'ui.academy.summerpopup.statsTitle',
    'ui.academy.summerpopup.moodTitle',
    'ui.academy.summerpopup.noStats',
    'ui.academy.summerpopup.stat.entry',
    'ui.academy.summerpopup.confirm',
];

interface LayoutNode {
    name?: string;
    id?: string;
    type?: string;
    skinSlot?: string;
    styleSlot?: string;
    children?: LayoutNode[];
}

interface EventRow {
    id: string;
    venue: string;
    titleKey: string;
    lineKey: string;
    statDelta: Record<string, number>;
    moodDelta: number;
    energyDelta: number;
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function layoutNodes(): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-summer-event-popup-main.json')).root);
    return out;
}

function eventRows(): EventRow[] {
    return readJson<{ events: EventRow[] }>(path.join(RES, 'data/academy-summer-events.json')).events;
}

function toPick(row: EventRow): AcademySummerEventPick {
    return {
        id: row.id,
        venue: row.venue as AcademySummerEventPick['venue'],
        titleKey: row.titleKey,
        lineKey: row.lineKey,
        statDelta: row.statDelta as AcademySummerEventPick['statDelta'],
        moodDelta: row.moodDelta,
        energyDelta: row.energyDelta,
    };
}

function pickOf(overrides: Partial<AcademySummerEventPick>): AcademySummerEventPick {
    return {
        id: 'TEST_01',
        venue: 'WEN',
        titleKey: 'ui.academy.summer.wen_01.title',
        lineKey: 'ui.academy.summer.wen_01.line',
        statDelta: { int: 2 },
        moodDelta: 3,
        energyDelta: -2,
        ...overrides,
    } as AcademySummerEventPick;
}

const identity = (key: string): string => key;

function partStrings(locale: string): Record<string, string> {
    return readJson<Record<string, string>>(path.join(I18N_PARTS, `SUMMERPOP.${locale}.json`));
}

function eventTitleStrings(locale: string): Record<string, string> {
    return readJson<Record<string, string>>(path.join(I18N_PARTS, `SUMMEREVT.${locale}.json`));
}

export function createAcademySummerEventPopupViewSuite(): TestSuite {
    const suite = new TestSuite('AcademySummerEventPopupView (夏訓事件彈窗)');

    suite.test('標題與內容取自事件的語系鍵；畫面帶出標題與內容文字', () => {
        const pick = pickOf({});
        const model = buildAcademySummerEventPopupModel(pick);
        assert.equals(pick.titleKey, model.titleKey, '標題鍵');
        assert.equals(pick.lineKey, model.lineKey, '內容鍵');
        const view = academySummerEventPopupView(model, identity);
        assert.equals(pick.titleKey, view.texts.summerEventTitle, '標題文字');
        assert.equals(pick.lineKey, view.texts.summerEventLine, '內容文字');
    });

    suite.test('數值變化只列非零的五維，順序為武統智政魅', () => {
        const model = buildAcademySummerEventPopupModel(
            pickOf({ statDelta: { cha: 1, str: -2, pol: 0, int: 3 } as AcademySummerEventPick['statDelta'] }),
        );
        assert.equals('str,int,cha', model.statRows.map((r) => r.stat).join(','), '列與順序');
        assert.equals('-2,3,1', model.statRows.map((r) => r.delta).join(','), '數值');
    });

    suite.test('數值變化文字：正數帶加號、負數保留負號，多列用全形空白分隔', () => {
        const model = buildAcademySummerEventPopupModel(
            pickOf({ statDelta: { str: -2, int: 3 } as AcademySummerEventPick['statDelta'] }),
        );
        const view = academySummerEventPopupView(model, (k) => ACADEMY_SUMMER_EVENT_POPUP_FALLBACK_ZH_TW[k] ?? k);
        assert.equals('武 -2　智 +3', view.texts.summerEventStats, '數值變化文字');
    });

    suite.test('沒有數值變化時顯示「這次沒有數值變化」', () => {
        const model = buildAcademySummerEventPopupModel(pickOf({ statDelta: {} as AcademySummerEventPick['statDelta'] }));
        assert.equals(0, model.statRows.length, '無列');
        const view = academySummerEventPopupView(model, (k) => ACADEMY_SUMMER_EVENT_POPUP_FALLBACK_ZH_TW[k] ?? k);
        assert.equals('這次沒有數值變化', view.texts.summerEventStats, '空白文案');
    });

    suite.test('心情變化：正負號正確顯示；零時整列隱藏', () => {
        const cases: Array<[number, string]> = [[3, '+3'], [-2, '-2'], [0, '']];
        for (const [delta, text] of cases) {
            const model = buildAcademySummerEventPopupModel(pickOf({ moodDelta: delta }));
            assert.equals(delta, model.moodDelta, `心情數值 ${delta}`);
            const texts = academySummerEventPopupView(model, identity).texts;
            assert.equals(text, texts.summerEventMood, `心情文字 ${delta}`);
            if (delta === 0) assert.equals('', texts.summerEventMoodTitle, '心情零時標題一起隱藏');
        }
    });

    suite.test('按確定只呼叫一次 onClose 並回傳 true；不改傳入的事件與模型', () => {
        const pick = pickOf({});
        const frozen = JSON.stringify(pick);
        const model: AcademySummerEventPopupModel = buildAcademySummerEventPopupModel(pick);
        const modelFrozen = JSON.stringify(model);
        let closed = 0;
        const ok = confirmAcademySummerEventPopup(() => { closed++; });
        assert.isTrue(ok, '回傳 true');
        assert.equals(1, closed, 'onClose 次數');
        assert.equals(frozen, JSON.stringify(pick), '事件未被改動');
        assert.equals(modelFrozen, JSON.stringify(model), '模型未被改動');
        assert.equals(true, academySummerEventPopupView(model, identity).enabled.summerEventConfirm, '確定鈕可按');
    });

    suite.test('事件池每則的標題與內容在 zh-TW 分檔都有文字', () => {
        const titles = eventTitleStrings('zh-TW');
        const rows = eventRows();
        assert.isTrue(rows.length > 0, '事件池有資料');
        for (const row of rows) {
            assert.isTrue(typeof titles[row.titleKey] === 'string' && titles[row.titleKey].length > 0, `${row.id} 標題`);
            assert.isTrue(typeof titles[row.lineKey] === 'string' && titles[row.lineKey].length > 0, `${row.id} 內容`);
            const model = buildAcademySummerEventPopupModel(toPick(row));
            const view = academySummerEventPopupView(model, (k) => titles[k] ?? k);
            assert.equals(titles[row.titleKey], view.texts.summerEventTitle, `${row.id} 標題文字`);
        }
    });

    suite.test('版面：每個節點 id 都在版面裡，且有 id 的節點都有 skin 或 style 槽', () => {
        const nodes = layoutNodes();
        const ids = nodes.filter((n) => n.id).map((n) => n.id as string);
        const view = academySummerEventPopupView(buildAcademySummerEventPopupModel(pickOf({})), identity);
        const textIds = Object.keys(view.texts);
        for (const id of textIds) {
            assert.isTrue(ids.indexOf(id) >= 0, `版面有節點 ${id}`);
        }
        assert.isTrue(ids.indexOf('summerEventConfirm') >= 0, '確定鈕節點');
        assert.isTrue(ids.indexOf('summerEventConfirmLabel') >= 0, '確定文字節點');
        for (const n of nodes) {
            if (n.type === 'label') assert.isTrue(!!n.styleSlot, `${n.name} 有 styleSlot`);
            if (n.type === 'panel' || n.type === 'button') assert.isTrue(!!n.skinSlot, `${n.name} 有 skinSlot`);
        }
    });

    suite.test('版面與 skin 槽齊全，screen 指向本版面與本 skin', () => {
        const skin = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, 'skins/academy-summer-event-popup-default.json'));
        const screen = readJson<{ layout: string; skin: string; uiId: string }>(
            path.join(SPEC, 'screens/academy-summer-event-popup-screen.json'),
        );
        assert.equals('academy-summer-event-popup-main', screen.layout, 'screen 版面');
        assert.equals('academy-summer-event-popup-default', screen.skin, 'screen skin');
        assert.equals('AcademySummerEventPopup', screen.uiId, 'uiId');
        for (const n of layoutNodes()) {
            const slot = n.skinSlot ?? n.styleSlot;
            if (slot) assert.isTrue(Object.prototype.hasOwnProperty.call(skin.slots, slot), `skin 有槽 ${slot}`);
        }
    });

    suite.test('四語系彈窗文案齊全，zh-TW 與後備字一致', () => {
        for (const locale of LOCALES) {
            const strings = partStrings(locale);
            for (const key of POPUP_KEYS) {
                assert.isTrue(typeof strings[key] === 'string' && strings[key].length > 0, `${locale} 有 ${key}`);
            }
        }
        const zh = partStrings('zh-TW');
        for (const key of POPUP_KEYS) {
            assert.equals(zh[key], ACADEMY_SUMMER_EVENT_POPUP_FALLBACK_ZH_TW[key], `後備字 ${key}`);
        }
    });

    return suite;
}
