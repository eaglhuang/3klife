/**
 * AcademySummerCampSelectView — 夏訓選擇畫面（PROG-2-campselect，A9）：
 * 四方針列表（來自夏訓引擎）、加成內容、可否開始與原因（第 24 回合起不能開始）、
 * 點選只回呼 onPick、不改傳入的狀態、版面節點與 skin 槽齊全、四語系文案齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SUMMER_CAMP_SELECT_FALLBACK_ZH_TW,
    ACADEMY_SUMMER_CAMP_SELECT_SLOTS,
    academySummerCampSelectView,
    buildAcademySummerCampSelectModel,
    pickAcademySummerCampSelectItem,
} from '../assets/scripts/ui/core/AcademySummerCampSelectView';
import { startSummerCamp, recordSummerCampTurn, summerCampRules, summerCampStartTurn } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { ACADEMY_SUMMER_CAMP_LAST_START_TURN } from '../assets/scripts/core/systems/nurture/AcademyYear2HomeView';
import type { AcademySummerCampPolicy } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';

const RES = path.resolve(__dirname, '../assets/resources');
const SPEC = path.join(RES, 'ui-spec');
const identity = (key: string): string => key;

interface LayoutNode {
    name?: string;
    id?: string;
    skinSlot?: string;
    styleSlot?: string;
    children?: LayoutNode[];
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) as T;
}

function layoutNodes(): LayoutNode[] {
    const layout = readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-summer-camp-select-main.json'));
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(layout.root);
    return out;
}

const FIRST = summerCampStartTurn();
const LAST = ACADEMY_SUMMER_CAMP_LAST_START_TURN;

export function createAcademySummerCampSelectViewSuite(): TestSuite {
    const suite = new TestSuite('AcademySummerCampSelectView');

    suite.test('四列依引擎方針順序：文院、武館、遊學、均衡，每列附加成與外出次數', () => {
        const model = buildAcademySummerCampSelectModel({ turn: FIRST, energy: 100 });
        assert.equals(ACADEMY_SUMMER_CAMP_SELECT_SLOTS, model.items.length);
        assert.equals('WEN,WU,YOUXUE,BALANCED', model.items.map((i) => i.id).join(','));
        const wen = model.items[0];
        assert.equals(80, wen.otherPct, '文院其餘 80');
        assert.equals('int,pol', wen.focus.map((f) => f.stat).join(','), '文院主修智、政');
        assert.equals(150, wen.focus[0].pct);
        assert.equals(1, model.items[2].outingEvents, '遊學附帶一次外出');
    });

    suite.test('第 19 回合起、精力足夠：四列都可開始、沒有原因', () => {
        const model = buildAcademySummerCampSelectModel({ turn: FIRST, energy: summerCampRules().energyFloor + summerCampRules().turns * summerCampRules().energyCostPerTurn });
        assert.isTrue(model.items.every((i) => i.enabled && i.reason === null));
    });

    suite.test('第 18 回合不能開始，原因寫明最早回合；第 24 回合起不能開始', () => {
        const early = buildAcademySummerCampSelectModel({ turn: FIRST - 1, energy: 500 });
        assert.isTrue(early.items.every((i) => !i.enabled));
        assert.equals('ui.academy.summercampselect.reason.tooEarly', early.items[0].reason?.key ?? '');
        assert.equals(FIRST, early.items[0].reason?.args[0] ?? -1);

        const lastOk = buildAcademySummerCampSelectModel({ turn: LAST, energy: 500 });
        assert.isTrue(lastOk.items.every((i) => i.enabled), '第 23 回合仍可開始');

        const late = buildAcademySummerCampSelectModel({ turn: LAST + 1, energy: 500 });
        assert.isTrue(late.items.every((i) => !i.enabled), '第 24 回合不能開始');
        assert.equals('ui.academy.summercampselect.reason.tooLate', late.items[0].reason?.key ?? '');
        assert.equals(LAST + 1, late.items[0].reason?.args[0] ?? -1, '原因寫第 24 回合');
    });

    suite.test('精力不足：原因帶所需精力；時間窗口的原因優先於精力', () => {
        const low = buildAcademySummerCampSelectModel({ turn: FIRST, energy: 0 });
        assert.equals('ui.academy.summercampview.reason.energy', low.items[0].reason?.key ?? '');
        assert.equals(low.requiredEnergy, low.items[0].reason?.args[0] ?? -1);
        const late = buildAcademySummerCampSelectModel({ turn: LAST + 1, energy: 0 });
        assert.equals('ui.academy.summercampselect.reason.tooLate', late.items[0].reason?.key ?? '');
    });

    suite.test('已開始或已練完：整列不可選，原因沿用夏訓進行中／已完成', () => {
        const running = recordSummerCampTurn(startSummerCamp('WU'));
        const inProgress = buildAcademySummerCampSelectModel({ turn: FIRST + 1, energy: 500, state: running });
        assert.isTrue(inProgress.items.every((i) => !i.enabled));
        assert.equals('ui.academy.summercampview.reason.inProgress', inProgress.items[0].reason?.key ?? '');

        let done = startSummerCamp('WEN');
        for (let i = 0; i < summerCampRules().turns; i++) done = recordSummerCampTurn(done);
        const finished = buildAcademySummerCampSelectModel({ turn: FIRST + 3, energy: 500, state: done });
        assert.equals('ui.academy.summercampview.reason.finished', finished.items[0].reason?.key ?? '');
    });

    suite.test('點選只回呼一次 onPick(id)；不能開始的列不回呼', () => {
        const ok = buildAcademySummerCampSelectModel({ turn: FIRST, energy: 500 });
        const picked: AcademySummerCampPolicy[] = [];
        assert.isTrue(pickAcademySummerCampSelectItem(ok, 'YOUXUE', (id) => picked.push(id)), '遊學可選');
        assert.equals('YOUXUE', picked.join(','), '回呼一次且為遊學');

        const late = buildAcademySummerCampSelectModel({ turn: LAST + 1, energy: 500 });
        assert.isFalse(pickAcademySummerCampSelectItem(late, 'WEN', (id) => picked.push(id)), '第 24 回合不可選');
        assert.equals(1, picked.length, '不能開始時不回呼');
    });

    suite.test('畫面：每列的節點有名稱、加成、原因與按鈕；不能開始的列要有原因文字', () => {
        const model = buildAcademySummerCampSelectModel({ turn: LAST + 1, energy: 500 });
        const view = academySummerCampSelectView(model, identity);
        assert.equals('第 24 回合起不能開始夏訓', view.texts.summerCampItemReason0 ?? '', '第 0 列原因（無語系時用繁中後備字）');
        assert.isTrue(view.actives.summerCampItemReason0 === true);
        assert.isTrue(view.enabled.summerCampItemPick0 === false);
        const ok = academySummerCampSelectView(buildAcademySummerCampSelectModel({ turn: FIRST, energy: 500 }), identity);
        assert.isTrue(ok.enabled.summerCampItemPick3 === true);
        assert.isTrue(ok.actives.summerCampItemReason0 === false);
        assert.equals('', ok.texts.summerCampItemReason0 ?? '', '可開始時沒有原因文字');
    });

    suite.test('畫面：主修列文字含屬性名與倍率（文院：智 ×1.5、政 ×1.5）', () => {
        const view = academySummerCampSelectView(buildAcademySummerCampSelectModel({ turn: FIRST, energy: 500 }), identity);
        const focus = view.texts.summerCampItemFocus0 ?? '';
        assert.isTrue(focus.indexOf('ui.academy.summercampview.stat.int') >= 0, '含智的 key');
        assert.isTrue(focus.indexOf('×1.5') >= 0, '含 ×1.5');
    });

    suite.test('傳入的狀態物件不被修改', () => {
        const state = recordSummerCampTurn(startSummerCamp('BALANCED'));
        const before = JSON.stringify(state);
        academySummerCampSelectView(buildAcademySummerCampSelectModel({ turn: FIRST + 1, energy: 10, state }), identity);
        assert.equals(before, JSON.stringify(state));
    });

    suite.test('版面：畫面輸出的節點 id 都在 academy-summer-camp-select-main.json 裡，且四列槽位齊全', () => {
        const ids = new Set(layoutNodes().map((n) => n.id).filter((v): v is string => typeof v === 'string'));
        const view = academySummerCampSelectView(buildAcademySummerCampSelectModel({ turn: FIRST, energy: 500 }), identity);
        for (const key of [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled)]) {
            assert.isTrue(ids.has(key), `版面缺節點 ${key}`);
        }
        for (let i = 0; i < ACADEMY_SUMMER_CAMP_SELECT_SLOTS; i++) {
            assert.isTrue(ids.has(`summerCampItem${i}`), `缺列 summerCampItem${i}`);
            assert.isTrue(ids.has(`summerCampItemPick${i}`), `缺按鈕 summerCampItemPick${i}`);
        }
        assert.isTrue(ids.has('summerCampSelectClose'), '缺關閉鈕');
    });

    suite.test('版面：skinSlot 都在 skin 裡定義，screen 指向存在的 layout 與 skin', () => {
        const skin = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, 'skins/academy-summer-camp-select-default.json'));
        for (const n of layoutNodes()) {
            if (n.skinSlot) assert.isTrue(n.skinSlot in skin.slots, `skin 缺槽 ${n.skinSlot}`);
        }
        const screen = readJson<{ layout: string; skin: string }>(path.join(SPEC, 'screens/academy-summer-camp-select-screen.json'));
        assert.equals('academy-summer-camp-select-main', screen.layout);
        assert.equals('academy-summer-camp-select-default', screen.skin);
    });

    suite.test('四語系文案齊全，zh-TW 與後備字一致', () => {
        const keys = Object.keys(ACADEMY_SUMMER_CAMP_SELECT_FALLBACK_ZH_TW);
        assert.isTrue(keys.length > 0);
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readJson<Record<string, string>>(path.join(RES, `i18n/${lang}.json`));
            for (const k of keys) {
                assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${lang} 缺 ${k}`);
            }
        }
        const tw = readJson<Record<string, string>>(path.join(RES, 'i18n/zh-TW.json'));
        for (const k of keys) {
            assert.equals(ACADEMY_SUMMER_CAMP_SELECT_FALLBACK_ZH_TW[k], tw[k], `後備字與 zh-TW 不同：${k}`);
        }
    });

    return suite;
}
